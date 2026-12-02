package app.f20cockpit;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.Context;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.reflect.Method;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Ponte serial com adaptadores OBD2 ELM327:
 *  - Bluetooth clássico (SPP/RFCOMM): ELM327, vLinker BM/FS, OBDLink LX/MX…
 *  - Wi-Fi (TCP): adaptadores em 192.168.0.10:35000
 * O protocolo ELM327 (comandos AT e PIDs) fica no TypeScript; aqui só envia uma linha e lê até o prompt '>'.
 */
@CapacitorPlugin(
    name = "ObdLink",
    permissions = { @Permission(alias = "bluetooth", strings = { Manifest.permission.BLUETOOTH_CONNECT, Manifest.permission.BLUETOOTH_SCAN }) }
)
public class ObdLinkPlugin extends Plugin {

    private static final UUID SPP = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private final ExecutorService io = Executors.newSingleThreadExecutor(); // uma operação por vez no adaptador
    private BluetoothSocket bt;
    private Socket tcp;
    private InputStream in;
    private OutputStream out;

    private boolean needsBtPermission() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && getPermissionState("bluetooth") != PermissionState.GRANTED;
    }

    private BluetoothAdapter adapter() {
        BluetoothManager m = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        return m == null ? null : m.getAdapter();
    }

    @PluginMethod
    public void listPaired(PluginCall call) {
        if (needsBtPermission()) { requestPermissionForAlias("bluetooth", call, "btPermsCallback"); return; }
        doList(call);
    }

    @PluginMethod
    public void connectBluetooth(PluginCall call) {
        if (needsBtPermission()) { requestPermissionForAlias("bluetooth", call, "btPermsCallback"); return; }
        doConnectBt(call);
    }

    @PermissionCallback
    private void btPermsCallback(PluginCall call) {
        if (getPermissionState("bluetooth") != PermissionState.GRANTED) { call.reject("Permissão de Bluetooth negada"); return; }
        if ("listPaired".equals(call.getMethodName())) doList(call); else doConnectBt(call);
    }

    @SuppressLint("MissingPermission")
    private void doList(PluginCall call) {
        BluetoothAdapter a = adapter();
        if (a == null) { call.reject("Este aparelho não tem Bluetooth"); return; }
        if (!a.isEnabled()) { call.reject("Ligue o Bluetooth do tablet"); return; }
        JSArray list = new JSArray();
        for (BluetoothDevice d : a.getBondedDevices()) {
            JSObject o = new JSObject();
            o.put("name", d.getName() == null ? d.getAddress() : d.getName());
            o.put("address", d.getAddress());
            list.put(o);
        }
        JSObject r = new JSObject();
        r.put("devices", list);
        call.resolve(r);
    }

    @SuppressLint("MissingPermission")
    private void doConnectBt(PluginCall call) {
        String address = call.getString("address");
        if (address == null) { call.reject("address obrigatório"); return; }
        io.execute(() -> {
            closeQuietly();
            BluetoothAdapter a = adapter();
            try {
                if (a == null) throw new IOException("Sem Bluetooth");
                a.cancelDiscovery();
                BluetoothDevice dev = a.getRemoteDevice(address);
                BluetoothSocket s;
                try {
                    s = dev.createRfcommSocketToServiceRecord(SPP);
                    s.connect();
                } catch (IOException first) {
                    // muitos clones ELM327 só aceitam conexão direta no canal RFCOMM 1
                    Method m = dev.getClass().getMethod("createRfcommSocket", int.class);
                    s = (BluetoothSocket) m.invoke(dev, 1);
                    s.connect();
                }
                bt = s;
                in = s.getInputStream();
                out = s.getOutputStream();
                call.resolve();
            } catch (Exception e) {
                closeQuietly();
                call.reject("Falha ao conectar no adaptador: " + e.getMessage());
            }
        });
    }

    private Network findWifiNetwork() {
        ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return null;
        for (Network n : cm.getAllNetworks()) {
            NetworkCapabilities c = cm.getNetworkCapabilities(n);
            if (c != null && c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) return n;
        }
        return null;
    }

    /** Abre o painel de Wi-Fi do Android para escolher/adicionar a rede do adaptador (ex.: "WiFi_OBDII"). */
    @PluginMethod
    public void openWifiSettings(PluginCall call) {
        Intent i = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
            ? new Intent(Settings.Panel.ACTION_WIFI)
            : new Intent(Settings.ACTION_WIFI_SETTINGS);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }

    /** Diz se há Wi-Fi conectado e o nome da rede (quando o Android permitir ler). */
    @PluginMethod
    public void wifiStatus(PluginCall call) {
        JSObject r = new JSObject();
        r.put("connected", findWifiNetwork() != null);
        call.resolve(r);
    }

    @PluginMethod
    public void connectTcp(PluginCall call) {
        String host = call.getString("host", "192.168.0.10");
        int port = call.getInt("port", 35000);
        io.execute(() -> {
            closeQuietly();
            try {
                // A rede do adaptador não tem internet: com 4G ligado, o Android manda tudo pelo 4G.
                // Por isso o socket é criado DENTRO da rede Wi-Fi (o resto do app continua usando o 4G).
                Network wifi = findWifiNetwork();
                Socket s = wifi != null ? wifi.getSocketFactory().createSocket() : new Socket();
                s.connect(new InetSocketAddress(host, port), 5000);
                tcp = s;
                in = s.getInputStream();
                out = s.getOutputStream();
                call.resolve();
            } catch (Exception e) {
                closeQuietly();
                call.reject("Falha no Wi-Fi do adaptador: " + e.getMessage());
            }
        });
    }

    /** Envia um comando e lê até o prompt '>' (ou até o tempo limite). */
    @PluginMethod
    public void send(PluginCall call) {
        String cmd = call.getString("cmd", "");
        int timeout = call.getInt("timeout", 2500);
        io.execute(() -> {
            if (out == null) { call.reject("desconectado"); return; }
            try {
                while (in.available() > 0) in.read(); // descarta sobras
                out.write((cmd + "\r").getBytes("US-ASCII"));
                out.flush();
                StringBuilder sb = new StringBuilder();
                long t0 = System.currentTimeMillis();
                byte[] buf = new byte[512];
                while (System.currentTimeMillis() - t0 < timeout) {
                    int n = in.available();
                    if (n > 0) {
                        int r = in.read(buf, 0, Math.min(n, buf.length));
                        if (r > 0) sb.append(new String(buf, 0, r, "US-ASCII"));
                        if (sb.indexOf(">") >= 0) break;
                    } else {
                        Thread.sleep(4);
                    }
                }
                JSObject r = new JSObject();
                r.put("response", sb.toString().replace(">", "").trim());
                r.put("timedOut", sb.indexOf(">") < 0);
                call.resolve(r);
            } catch (Exception e) {
                closeQuietly();
                call.reject("Conexão com o adaptador perdida: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void disconnect(PluginCall call) {
        io.execute(() -> { closeQuietly(); call.resolve(); });
    }

    private void closeQuietly() {
        try { if (bt != null) bt.close(); } catch (Exception ignored) {}
        try { if (tcp != null) tcp.close(); } catch (Exception ignored) {}
        bt = null; tcp = null; in = null; out = null;
    }
}
