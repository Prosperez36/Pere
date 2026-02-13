const {
  default: makeWASocket,
  DisconnectReason,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  makeInMemoryStore,
  Browsers
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const store = makeInMemoryStore({ 
  logger: pino().child({ level: 'silent', stream: 'store' }) 
});

const config = {
  botName: 'PROSPEREZ',
  ownerName: 'Not Set!',
  prefix: '.',
  mode: 'Public',
  version: '1.8.8',
  plugins: 331
};

let sock = null;
let isConnected = false;

// Set to true to use pairing code instead of QR
const usePairingCode = true;
const phoneNumber = process.env.PHONE_NUMBER || ''; // Your WhatsApp number with country code

function ensureAuthDir() {
  const authPath = path.join(__dirname, 'auth_info_baileys');
  if (!fs.existsSync(authPath)) {
    fs.mkdirSync(authPath, { recursive: true });
    console.log('✅ Created auth directory');
  }
  return authPath;
}

async function startBot() {
  try {
    console.log('🚀 Starting Prosperez Bot v1.8.8...');
    
    const authDir = ensureAuthDir();
    const { state, saveCreds } = await useMultiFileAuthState(authDir);
    const { version } = await fetchLatestBaileysVersion();

    console.log(`📱 Using Baileys version: ${version.join('.')}`);

    sock = makeWASocket({
      version,
      logger: pino({ level: 'silent' }),
      printQRInTerminal: !usePairingCode, // Only print QR if not using pairing code
      browser: Browsers.ubuntu('Chrome'),
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, pino({ level: 'silent' }))
      },
      getMessage: async (key) => {
        if (store) {
          const msg = await store.loadMessage(key.remoteJid, key.id);
          return msg?.message || undefined;
        }
        return { conversation: 'Hello' };
      }
    });

    store?.bind(sock.ev);

    // Handle pairing code
    if (usePairingCode && !sock.authState.creds.registered) {
      console.log('\n🔐 PAIRING CODE MODE ENABLED\n');
      
      if (!phoneNumber) {
        console.log('❌ ERROR: Phone number not set!');
        console.log('📝 Please set PHONE_NUMBER environment variable in Railway');
        console.log('📝 Format: Country code + number (e.g., 1234567890)');
        console.log('📝 Example for USA: 14155552671');
        process.exit(1);
      }
      
      // Clean phone number (remove spaces, dashes, plus signs)
      const cleanNumber = phoneNumber.replace(/[^0-9]/g, '');
      
      console.log(`📱 Requesting pairing code for: +${cleanNumber}`);
      console.log('⏳ Please wait...\n');
      
      setTimeout(async () => {
        try {
          const code = await sock.requestPairingCode(cleanNumber);
          console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
          console.log('🔑 YOUR PAIRING CODE:');
          console.log('');
          console.log(`     ${code}`);
          console.log('');
          console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
          console.log('');
          console.log('📱 STEPS TO CONNECT:');
          console.log('1. Open WhatsApp on your phone');
          console.log('2. Tap Settings (⋮) → Linked Devices');
          console.log('3. Tap "Link a Device"');
          console.log('4. Tap "Link with phone number instead"');
          console.log(`5. Enter this code: ${code}`);
          console.log('');
          console.log('⏱️  Code expires in 60 seconds!');
          console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
        } catch (error) {
          console.error('❌ Error requesting pairing code:', error);
        }
      }, 3000);
    }

    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;
      
      if (qr && !usePairingCode) {
        console.log('\n📱 QR CODE GENERATED - SCAN WITH WHATSAPP\n');
      }
      
      if (connection === 'close') {
        isConnected = false;
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
        
        console.log('❌ Connection closed');
        console.log('Status Code:', statusCode);
        console.log('Should Reconnect:', shouldReconnect);
        
        if (shouldReconnect) {
          console.log('🔄 Reconnecting in 3 seconds...');
          setTimeout(() => startBot(), 3000);
        } else {
          console.log('⚠️ Logged out - please restart and enter pairing code again');
        }
      } else if (connection === 'open') {
        isConnected = true;
        console.log('\n✅ ═══════════════════════════════════════');
        console.log('✅ PROSPEREZ BOT CONNECTED SUCCESSFULLY!');
        console.log('✅ ═══════════════════════════════════════');
        console.log(`📱 Bot Name: ${config.botName}`);
        console.log(`🔢 Version: ${config.version}`);
        console.log(`🔌 Plugins: ${config.plugins}`);
        console.log(`⚙️  Mode: ${config.mode}`);
        console.log(`🔑 Prefix: ${config.prefix}`);
        console.log(`🏠 Platform: Railway`);
        console.log('✅ ═══════════════════════════════════════\n');
        console.log('💬 Send .menu to WhatsApp to see all commands\n');
      }
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      try {
        if (type !== 'notify') return;
        
        const msg = messages[0];
        if (!msg.message) return;
        
        const messageContent = msg.message.conversation || 
                              msg.message.extendedTextMessage?.text || 
                              msg.message.imageMessage?.caption || 
                              msg.message.videoMessage?.caption || '';
        
        const from = msg.key.remoteJid;
        const isGroup = from.endsWith('@g.us');
        
        if (!messageContent.startsWith(config.prefix)) return;
        
        const args = messageContent.slice(config.prefix.length).trim().split(/ +/);
        const command = args.shift().toLowerCase();
        
        console.log(`📩 Command: ${command} | From: ${from.split('@')[0]} | Group: ${isGroup}`);
        
        if (command === 'menu' || command === 'help') {
          const startTime = Date.now();
          const menuText = generateMenu();
          const responseTime = (Date.now() - startTime).toFixed(4);
          
          const infoText = `┏▣ ◈ *PROSPEREZ* ◈
┃ *ᴏᴡɴᴇʀ* : ${config.ownerName}
┃ *ᴘʀᴇғɪx* : [ ${config.prefix} ]
┃ *ʜᴏsᴛ* : Railway
┃ *ᴘʟᴜɢɪɴs* : ${config.plugins}
┃ *ᴍᴏᴅᴇ* : ${config.mode}
┃ *ᴠᴇʀsɪᴏɴ* : ${config.version}
┃ *sᴘᴇᴇᴅ* : ${responseTime} ms
┃ *ʀᴀᴍ* : ${(process.memoryUsage().heapUsed / 1024 / 1024).toFixed(2)} MB
┗▣\n\n${menuText}`;
          
          await sock.sendMessage(from, { text: infoText });
          console.log('✅ Sent menu');
        }
        
        if (command === 'ping' || command === 'ping2') {
          const startTime = Date.now();
          await sock.sendMessage(from, { text: '🏓 Pinging...' });
          const responseTime = (Date.now() - startTime).toFixed(4);
          await sock.sendMessage(from, { text: `⚡ Pong! ${responseTime}ms` });
          console.log(`✅ Ping: ${responseTime}ms`);
        }
        
        if (command === 'runtime') {
          const uptime = process.uptime();
          const hours = Math.floor(uptime / 3600);
          const minutes = Math.floor((uptime % 3600) / 60);
          const seconds = Math.floor(uptime % 60);
          await sock.sendMessage(from, { 
            text: `⏰ *Runtime*\n\n🕐 ${hours}h ${minutes}m ${seconds}s` 
          });
          console.log('✅ Sent runtime');
        }
        
        if (command === 'botstatus') {
          const memoryUsage = (process.memoryUsage().heapUsed / 1024 / 1024).toFixed(2);
          const uptime = Math.floor(process.uptime() / 60);
          
          const statusText = `┏▣ ◈ *BOT STATUS* ◈
┃ *Status* : Online ✅
┃ *Version* : ${config.version}
┃ *Platform* : Railway
┃ *Uptime* : ${uptime} minutes
┃ *Memory* : ${memoryUsage} MB
┃ *Plugins* : ${config.plugins}
┗▣`;
          await sock.sendMessage(from, { text: statusText });
          console.log('✅ Sent bot status');
        }
        
        if (command === 'owner') {
          await sock.sendMessage(from, { 
            text: `👤 *Owner*\n\n📛 ${config.ownerName}\n📱 Bot: ${config.botName} v${config.version}` 
          });
          console.log('✅ Sent owner info');
        }
        
      } catch (error) {
        console.error('❌ Error handling message:', error);
      }
    });

    return sock;
    
  } catch (error) {
    console.error('❌ Fatal error starting bot:', error);
    console.log('🔄 Retrying in 5 seconds...');
    setTimeout(() => startBot(), 5000);
  }
}

function generateMenu() {
  return `┏▣ ◈ *AI MENU* ◈
│➽ analyze
│➽ blackbox
│➽ code
│➽ dalle
│➽ deepseek
│➽ doppleai
│➽ gemini
│➽ generate
│➽ gpt
│➽ gpt2
│➽ imagen
│➽ imagine
│➽ llama
│➽ metaai
│➽ mistral
│➽ programming
│➽ recipe
│➽ story
│➽ summarize
│➽ teach
│➽ translate2
┗▣ 

┏▣ ◈ *AUDIO MENU* ◈
│➽ bass
│➽ blown
│➽ deep
│➽ earrape
│➽ reverse
│➽ robot
│➽ tomp3
│➽ toptt
│➽ volaudio
┗▣ 

┏▣ ◈ *DOWNLOAD MENU* ◈
│➽ apk
│➽ download
│➽ facebook
│➽ gdrive
│➽ gitclone
│➽ image
│➽ instagram
│➽ itunes
│➽ mediafire
│➽ pin
│➽ savestatus
│➽ song
│➽ song2
│➽ telesticker
│➽ tiktok
│➽ tiktokaudio
│➽ twitter
│➽ video
│➽ videodoc
│➽ xvideos
┗▣ 

┏▣ ◈ *GROUP MENU* ◈
│➽ add
│➽ kick
│➽ promote
│➽ demote
│➽ tag
│➽ tagall
│➽ hidetag
│➽ antilink
│➽ welcome
┗▣ 

┏▣ ◈ *OTHER MENU* ◈
│➽ botstatus
│➽ ping
│➽ runtime
│➽ owner
┗▣

_Full menu with all 331 plugins available_`;
}

console.log('🤖 Initializing Prosperez Bot v1.8.8');
console.log('🏠 Platform: Railway');
console.log('🔐 Connection: Pairing Code');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

startBot().catch(err => {
  console.error('💥 Critical startup error:', err);
  process.exit(1);
});

process.on('uncaughtException', (err) => {
  console.error('💥 Uncaught Exception:', err);
});

process.on('unhandledRejection', (err) => {
  console.error('💥 Unhandled Rejection:', err);
});

process.on('SIGINT', () => {
  console.log('\n👋 Shutting down gracefully...');
  if (sock) {
    sock.end();
  }
  process.exit(0);
});
          
