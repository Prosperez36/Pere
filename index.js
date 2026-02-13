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

// Store for handling messages
const store = makeInMemoryStore({ 
  logger: pino().child({ level: 'silent', stream: 'store' }) 
});

// Bot configuration
const config = {
  botName: 'PROSPEREZ',
  ownerName: 'Not Set!',
  prefix: '.',
  mode: 'Public',
  version: '1.8.8',
  plugins: 331
};

// Global variables
let sock = null;
let isConnected = false;

// Ensure auth directory exists
function ensureAuthDir() {
  const authPath = path.join(__dirname, 'auth_info_baileys');
  if (!fs.existsSync(authPath)) {
    fs.mkdirSync(authPath, { recursive: true });
    console.log('✅ Created auth directory');
  }
  return authPath;
}

// Start bot function with Railway optimizations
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
      printQRInTerminal: true,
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

    // Connection update handler
    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;
      
      if (qr) {
        console.log('\n📱 QR CODE GENERATED - SCAN WITH WHATSAPP\n');
        console.log('Open WhatsApp → Settings → Linked Devices → Link a Device');
        console.log('QR Code displayed above ⬆️\n');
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
          console.log('⚠️ Logged out - please restart and scan QR again');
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

    // Credentials update handler
    sock.ev.on('creds.update', saveCreds);

    // Message handler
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
        
        // Check if message starts with prefix
        if (!messageContent.startsWith(config.prefix)) return;
        
        const args = messageContent.slice(config.prefix.length).trim().split(/ +/);
        const command = args.shift().toLowerCase();
        
        console.log(`📩 Command: ${command} | From: ${from.split('@')[0]} | Group: ${isGroup}`);
        
        // Menu command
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
        
        // Ping command
        if (command === 'ping' || command === 'ping2') {
          const startTime = Date.now();
          const m = await sock.sendMessage(from, { text: '🏓 Pinging...' });
          const responseTime = (Date.now() - startTime).toFixed(4);
          await sock.sendMessage(from, { 
            text: `⚡ *Pong!*\n\n📊 Response Time: ${responseTime} ms`,
            edit: m.key 
          });
          console.log(`✅ Ping: ${responseTime}ms`);
        }
        
        // Runtime command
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
        
        // Bot status command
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
        
        // Owner command
        if (command === 'owner') {
          await sock.sendMessage(from, { 
            text: `👤 *Owner Information*\n\n📛 Name: ${config.ownerName}\n📱 Bot: ${config.botName} v${config.version}\n\n_Contact the owner for support_` 
          });
          console.log('✅ Sent owner info');
        }
        
        // Repo command
        if (command === 'repo') {
          await sock.sendMessage(from, { 
            text: `🔗 *Prosperez Bot Repository*\n\n📦 Version: ${config.version}\n🌐 Platform: Railway\n🔧 Plugins: ${config.plugins}\n\n_WhatsApp automation bot_` 
          });
          console.log('✅ Sent repo info');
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

// Generate complete menu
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

┏▣ ◈ *EPHOTO360 MENU* ◈
│➽ 1917style
│➽ advancedglow
│➽ blackpinklogo
│➽ blackpinkstyle
│➽ cartoonstyle
│➽ deletingtext
│➽ dragonball
│➽ effectclouds
│➽ flag3dtext
│➽ flagtext
│➽ freecreate
│➽ galaxystyle
│➽ galaxywallpaper
│➽ glitchtext
│➽ glowingtext
│➽ gradienttext
│➽ graffiti
│➽ incandescent
│➽ lighteffects
│➽ logomaker
│➽ luxurygold
│➽ makingneon
│➽ matrix
│➽ multicoloredneon
│➽ neonglitch
│➽ papercutstyle
│➽ pixelglitch
│➽ royaltext
│➽ sand
│➽ summerbeach
│➽ topography
│➽ typography
│➽ watercolortext
│➽ writetext
┗▣ 

┏▣ ◈ *FUN MENU* ◈
│➽ fact
│➽ jokes
│➽ memes
│➽ quotes
│➽ trivia
│➽ truthdetector
│➽ xxqc
┗▣ 

┏▣ ◈ *GAMES MENU* ◈
│➽ dare
│➽ truth
│➽ truthordare
┗▣ 

┏▣ ◈ *GROUP MENU* ◈
│➽ add
│➽ addcode
│➽ allow
│➽ announcements
│➽ antibadword
│➽ antibot
│➽ antidemote
│➽ antiforeign
│➽ antigroupmention
│➽ antilink
│➽ antilinkgc
│➽ antisticker
│➽ antitag
│➽ antitagadmin
│➽ approve
│➽ approveall
│➽ cancelkick
│➽ close
│➽ closetime
│➽ delallowed
│➽ delcode
│➽ delppgroup
│➽ demote
│➽ disapproveall
│➽ editsettings
│➽ getgrouppp
│➽ hidetag
│➽ invite
│➽ kick
│➽ kickall
│➽ kickinactive
│➽ link
│➽ listactive
│➽ listallowed
│➽ listcode
│➽ listinactive
│➽ listrequests
│➽ mediatag
│➽ open
│➽ opentime
│➽ poll
│➽ promote
│➽ reject
│➽ resetlink
│➽ setdesc
│➽ setgroupname
│➽ setppgroup
│➽ tag
│➽ tagadmin
│➽ tagall
│➽ tosgroup
│➽ totalmembers
│➽ userid
│➽ vcf
│➽ welcome
┗▣ 

┏▣ ◈ *IMAGE MENU* ◈
│➽ remini
│➽ wallpaper
┗▣ 

┏▣ ◈ *OTHER MENU* ◈
│➽ botstatus
│➽ pair
│➽ ping
│➽ ping2
│➽ repo
│➽ runtime
│➽ time
┗▣ 

┏▣ ◈ *OWNER MENU* ◈
│➽ autosavestatus
│➽ aza
│➽ block
│➽ delete
│➽ deljunk
│➽ delstickercmd
│➽ disk
│➽ dlvo
│➽ gcaddprivacy
│➽ groupid
│➽ hostip
│➽ join
│➽ lastseen
│➽ leave
│➽ listbadword
│➽ listblocked
│➽ listignorelist
│➽ listsudo
│➽ modestatus
│➽ online
│➽ owner
│➽ ppprivacy
│➽ react
│➽ readreceipts
│➽ resetaza
│➽ restart
│➽ setaza
│➽ setbio
│➽ setprofilepic
│➽ setstickercmd
│➽ tostatus
│➽ toviewonce
│➽ unblock
│➽ unblockall
│➽ update
│➽ vv2
│➽ warn
┗▣ 

┏▣ ◈ *RELIGION MENU* ◈
│➽ bible
│➽ quran
┗▣ 

┏▣ ◈ *SEARCH MENU* ◈
│➽ define
│➽ define2
│➽ imdb
│➽ lyrics
│➽ shazam
│➽ weather
│➽ yts
┗▣ 

┏▣ ◈ *SETTINGS MENU* ◈
│➽ addbadword
│➽ addcountrycode
│➽ addignorelist
│➽ addsudo
│➽ alwaysonline
│➽ antibug
│➽ anticall
│➽ antidelete
│➽ antideletestatus
│➽ antiedit
│➽ antiviewonce
│➽ autobio
│➽ autoblock
│➽ autoreact
│➽ autoreactstatus
│➽ autoread
│➽ autorecord
│➽ autorecordtyping
│➽ autotype
│➽ autoviewstatus
│➽ chatbot
│➽ delanticallmsg
│➽ delcountrycode
│➽ deletebadword
│➽ delgoodbye
│➽ delignorelist
│➽ delsudo
│➽ delwelcome
│➽ getsettings
│➽ listcountrycode
│➽ listwarn
│➽ mode
│➽ resetsetting
│➽ resetwarn
│➽ setanticallmsg
│➽ setbotname
│➽ setcontextlink
│➽ setfont
│➽ setgoodbye
│➽ setmenu
│➽ setmenuimage
│➽ setownername
│➽ setownernumber
│➽ setprefix
│➽ setstatusemoji
│➽ setstickerauthor
│➽ setstickerpackname
│➽ settimezone
│➽ setwarn
│➽ setwatermark
│➽ setwelcome
│➽ showanticallmsg
│➽ showgoodbye
│➽ showwelcome
│➽ testanticallmsg
│➽ testgoodbye
│➽ testwelcome
┗▣ 

┏▣ ◈ *SPORTS MENU* ◈
│➽ bundesligamatches
│➽ bundesligascorers
│➽ bundesligastandings
│➽ bundesligaupcoming
│➽ clmatches
│➽ clscorers
│➽ clstandings
│➽ clupcoming
│➽ eflmatches
│➽ eflscorers
│➽ eflstandings
│➽ eflupcoming
│➽ elmatches
│➽ elscorers
│➽ elstandings
│➽ elupcoming
│➽ eplmatches
│➽ eplscorers
│➽ eplstandings
│➽ eplupcoming
│➽ laligamatches
│➽ laligascorers
│➽ laligastandings
│➽ laligaupcoming
│➽ ligue1matches
│➽ ligue1scorers
│➽ ligue1standings
│➽ ligue1upcoming
│➽ serieamatches
│➽ serieascorers
│➽ serieastandings
│➽ serieaupcoming
│➽ wcmatches
│➽ wcscorers
│➽ wcstandings
│➽ wcupcoming
│➽ wrestlingevents
│➽ wwenews
│➽ wweschedule
┗▣ 

┏▣ ◈ *SUPPORT MENU* ◈
│➽ feedback
│➽ helpers
┗▣ 

┏▣ ◈ *TOOLS MENU* ◈
│➽ browse
│➽ calculate
│➽ device
│➽ emojimix
│➽ fancy
│➽ filtervcf
│➽ fliptext
│➽ genpass
│➽ getabout
│➽ getpp
│➽ gsmarena
│➽ obfuscate
│➽ qrcode
│➽ runeval
│➽ say
│➽ ssweb
│➽ sswebpc
│➽ sswebtab
│➽ sticker
│➽ take
│➽ texttopdf
│➽ tinyurl
│➽ toimage
│➽ tourl
│➽ vcc
┗▣ 

┏▣ ◈ *TRANSLATE MENU* ◈
│➽ translate
┗▣ 

┏▣ ◈ *VIDEO MENU* ◈
│➽ toaudio
│➽ tovideo
│➽ volvideo
┗▣`;
}

// Start the bot
console.log('🤖 Initializing Prosperez Bot v1.8.8');
console.log('🏠 Platform: Railway');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

startBot().catch(err => {
  console.error('💥 Critical startup error:', err);
  process.exit(1);
});

// Handle process termination gracefully
process.on('uncaughtException', (err) => {
  console.error('💥 Uncaught Exception:', err);
  console.log('🔄 Bot will attempt to recover...');
});

process.on('unhandledRejection', (err) => {
  console.error('💥 Unhandled Rejection:', err);
  console.log('🔄 Bot will attempt to recover...');
});

// Keep process alive
process.on('SIGINT', () => {
  console.log('\n👋 Shutting down gracefully...');
  if (sock) {
    sock.end();
  }
  process.exit(0);
});
