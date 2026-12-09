/**
 * WeighTech – Digital Weighbridge Solution — Local Serial Bridge (RS-232 -> WebSocket)
 * Jalankan di PC Windows yang terhubung langsung ke indikator timbangan via RS-232 / USB-to-Serial.
 *
 * Cara jalan:
 *   npm install
 *   npm start
 *
 * WebSocket endpoint: ws://127.0.0.1:8765
 */

const { SerialPort } = require('serialport');
const { ReadlineParser } = require('@serialport/parser-readline');
const { WebSocketServer } = require('ws');

const WS_PORT = Number(process.env.BRIDGE_PORT || 8765);
const wss = new WebSocketServer({ host: '127.0.0.1', port: WS_PORT });

let activePort = null;
let activeConfig = null;

function broadcast(payload) {
  const json = JSON.stringify(payload);
  wss.clients.forEach((client) => {
    if (client.readyState === 1) {
      client.send(json);
    }
  });
}

async function listAvailablePorts() {
  const ports = await SerialPort.list();
  return ports.map((p) => ({
    path: p.path,
    manufacturer: p.manufacturer || '',
    friendlyName: p.friendlyName || p.path,
  }));
}

function closePort() {
  return new Promise((resolve) => {
    if (!activePort) return resolve();
    const portToClose = activePort;
    activePort = null;
    activeConfig = null;
    if (portToClose.isOpen) {
      portToClose.close(() => {
        broadcast({ type: 'status', connected: false, message: 'Port ditutup.' });
        resolve();
      });
    } else {
      resolve();
    }
  });
}

async function openPort(config) {
  await closePort();
  const portName = String(config.portName || 'COM1');
  const baudRate = Number(config.baudRate || 9600);
  const dataBits = Number(config.dataBits || 8);
  const stopBits = Number(config.stopBits || 1);
  const parity = ['none', 'even', 'odd'].includes(config.parity) ? config.parity : 'none';
  const rtscts = config.flowControl === 'hardware';
  const xon = config.flowControl === 'xonxoff';
  const xoff = config.flowControl === 'xonxoff';

  activeConfig = { portName, baudRate, dataBits, stopBits, parity, flowControl: config.flowControl || 'none' };

  const port = new SerialPort({
    path: portName,
    baudRate,
    dataBits,
    stopBits,
    parity,
    rtscts,
    xon,
    xoff,
    autoOpen: false,
  });

  const parser = port.pipe(new ReadlineParser({ delimiter: '\r\n' }));

  parser.on('data', (line) => {
    const raw = String(line).trim();
    if (!raw) return;
    broadcast({
      type: 'reading',
      raw,
      portName,
      baudRate,
      timestamp: new Date().toISOString(),
    });
  });

  port.on('error', (err) => {
    broadcast({
      type: 'error',
      message: `Error port ${portName}: ${err.message}`,
    });
  });

  port.on('close', () => {
    broadcast({
      type: 'status',
      connected: false,
      portName,
      message: `Koneksi port ${portName} terputus.`,
    });
  });

  return new Promise((resolve, reject) => {
    port.open((err) => {
      if (err) {
        broadcast({ type: 'error', message: `Gagal membuka ${portName}: ${err.message}` });
        return reject(err);
      }
      activePort = port;
      broadcast({
        type: 'status',
        connected: true,
        portName,
        baudRate,
        message: `Terhubung ke ${portName} @ ${baudRate} bps`,
      });
      resolve();
    });
  });
}

wss.on('connection', async (ws) => {
  ws.send(
    JSON.stringify({
      type: 'hello',
      bridgeVersion: '1.0.0',
      connected: Boolean(activePort && activePort.isOpen),
      config: activeConfig,
    })
  );

  ws.on('message', async (rawMsg) => {
    try {
      const cmd = JSON.parse(String(rawMsg));
      if (cmd.type === 'list_ports') {
        const ports = await listAvailablePorts();
        ws.send(JSON.stringify({ type: 'ports', ports }));
      } else if (cmd.type === 'connect') {
        await openPort(cmd.config || {});
      } else if (cmd.type === 'disconnect') {
        await closePort();
      } else if (cmd.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong', timestamp: new Date().toISOString() }));
      }
    } catch (err) {
      ws.send(JSON.stringify({ type: 'error', message: err.message || 'Perintah tidak valid' }));
    }
  });
});

console.log(`[WeighTech] Local Serial Bridge aktif di ws://127.0.0.1:${WS_PORT}`);
