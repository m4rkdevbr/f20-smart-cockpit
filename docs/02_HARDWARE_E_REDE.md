# Hardware e rede no carro

## Lista de compras
| Item | Para quê | Observação |
|---|---|---|
| **Raspberry Pi Zero 2 W** + cartão 32 GB + fonte 12 V→5 V/3 A | gateway: lê o OBD e serve a UI | recomendado: concentra OBD, TLS e a UI fora do iPad |
| **Adaptador OBD2 de qualidade** (vLinker MC+/FS, OBDLink, Vgate iCar Pro) | telemetria + UDS BMW | evite clones ELM327 baratos: falham em comandos AT avançados (ATCEA) |
| Variante do adaptador | | **Bluetooth clássico** → só com o Pi · **Wi-Fi** → Pi ou iPad direto · **BLE** → não serve (Safari 15 não tem Web Bluetooth) |
| Carregador 12 V USB de **2,4 A** | iPad Air 2 | com 1 A o iPad descarrega usando a tela |
| Botão rotativo Bluetooth (teclado/mídia HID) | "iDrive" no console | parea no iPad como teclado. Teclas suportadas: setas, Enter, Esc, roda, faixa anterior/próxima, play |
| Suporte firme + para-sol | | calor estufa bateria velha |

## Rede (opção recomendada)
```
Celular (hotspot 4G "F20") ──Wi-Fi──► iPad   (internet + UI do Pi)
                            └─Wi-Fi──► Pi     (envia telemetria; acesso à VPS)
Pi ──Bluetooth rfcomm──► adaptador OBD
```
1. Fixe o IP do Pi no hotspot (ou use `f20.local`).
2. No Pi: `bash ~/f20-cockpit/setup_pi.sh AA:BB:CC:DD:EE:FF` (MAC do adaptador).
3. No iPad, abra `https://IP_DO_PI:8443/?vps=https://brain.SEUDOMINIO&token=SEU_TOKEN&telemetry=wss://IP_DO_PI:8765`
   → Compartilhar → **Adicionar à Tela de Início** → abra pelo ícone (tela cheia).
4. Ajustes → Acessibilidade → **Acesso Guiado** ligado. No app, triplo clique no Home → Iniciar. Bloqueio automático: **Nunca**.

## HTTPS local (obrigatório para voz, GPS e sensores)
O `setup_pi.sh` gera o certificado com **mkcert**. Para o iPad confiar nele:
1. Copie o `rootCA.pem` (caminho mostrado pelo script) para o iPad (AirDrop não existe no Windows: envie por e-mail para você mesmo ou sirva com `python -m http.server`).
2. Abra o arquivo no iPad → Ajustes → **Perfil Transferido** → Instalar.
3. Ajustes → Geral → Sobre → **Ajustes de Confiança de Certificado** → ative o "mkcert".

## Ligar/desligar com o carro
- O iPad fica em Acesso Guiado. Quando a USB perde energia, ele continua na bateria; ajuste "Bloqueio automático" ou use Atalhos (automação por carregador, se disponível no seu iPadOS).
- O Pi detecta a ignição pela tensão (ELM `ATRV` < 13 V e RPM 0) e grava o **Diário de Bordo** ao desligar.
