# Local Serial Bridge (RS-232) — WeighTech – Digital Weighbridge Solution

Aplikasi pendamping ringan berbasis Node.js untuk membaca indikator timbangan truk melalui port Serial RS-232 (`COM1`, `COM2`, dst.) di komputer Windows dan mengirimkannya secara real-time ke aplikasi web WeighTech – Digital Weighbridge Solution.

## Prasyarat
- Node.js v18 atau lebih baru di komputer operator timbangan Windows.
- Kabel RS-232 / USB-to-Serial sudah terpasang dan driver COM port aktif di Windows Device Manager.

## Instalasi & Menjalankan
```bash
cd local-serial-bridge
npm install
npm start
```

Server WebSocket lokal akan aktif di `ws://127.0.0.1:8765`.
Buka menu **Pengaturan Timbangan** pada aplikasi web, pilih mode **Local Serial Bridge**, atur COM Port & Baud Rate sesuai indikator, lalu klik **CONNECT**.
