{\rtf1\ansi\ansicpg1252\cocoartf2822
\cocoatextscaling0\cocoaplatform0{\fonttbl\f0\fswiss\fcharset0 Helvetica;}
{\colortbl;\red255\green255\blue255;}
{\*\expandedcolortbl;;}
\paperw11900\paperh16840\margl1440\margr1440\vieww11520\viewh8400\viewkind0
\pard\tx720\tx1440\tx2160\tx2880\tx3600\tx4320\tx5040\tx5760\tx6480\tx7200\tx7920\tx8640\pardirnatural\partightenfactor0

\f0\fs24 \cf0 // EdgeMatrix Tracker Bot (Node.js, Telegraf, Helius RPC)\
// Features:\
// - /start with inline buttons: Add / List / Remove\
// - Add multiple Solana wallets per chat\
// - Poll Helius for new signatures + fetch transactions\
// - Tag logs (RAYDIUM/PUMP/JUPITER/PHOTON/METEORA/ORCA)\
// - JSON persistence (data.json)\
\
import \{ Telegraf, Markup \} from 'telegraf';\
import fetch from 'node-fetch';\
import fs from 'fs-extra';\
\
const BOT_TOKEN = process.env.BOT_TOKEN;\
const HELIUS_KEY = process.env.HELIUS_KEY;\
if (!BOT_TOKEN || !HELIUS_KEY) \{\
  console.error("\uc0\u10060  Set BOT_TOKEN and HELIUS_KEY environment variables.");\
  process.exit(1);\
\}\
\
const bot = new Telegraf(BOT_TOKEN);\
\
// ---- persistence ----\
const DB_FILE = './data.json';\
let DB = \{ chats: \{\} \}; // chats[chatId] = \{ wallets: \{ addr: \{ lastSig: null \} \}, mode: null \}\
await fs.ensureFile(DB_FILE);\
try \{\
  const raw = await fs.readFile(DB_FILE, 'utf8');\
  if (raw.trim()) DB = JSON.parse(raw);\
\} catch \{\}\
const saveDB = async () => fs.writeFile(DB_FILE, JSON.stringify(DB, null, 2));\
\
// ---- helpers ----\
const getChat = (id) => \{\
  if (!DB.chats[id]) DB.chats[id] = \{ wallets: \{\}, mode: null \};\
  return DB.chats[id];\
\};\
\
const heliusRPC = `https://mainnet.helius-rpc.com/?api-key=$\{HELIUS_KEY\}`;\
\
async function helius(method, params) \{\
  const r = await fetch(heliusRPC, \{\
    method: 'POST',\
    headers: \{'content-type':'application/json'\},\
    body: JSON.stringify(\{ jsonrpc:'2.0', id:1, method, params \})\
  \});\
  const j = await r.json();\
  if (j.error) throw new Error(JSON.stringify(j.error));\
  return j.result;\
\}\
\
async function getSignaturesForAddress(address, before = null, limit = 50) \{\
  const params = [address, \{ limit, ...(before ? \{ before \} : \{\}) \}];\
  return helius('getSignaturesForAddress', params);\
\}\
\
async function getTransactions(signatures) \{\
  if (!signatures.length) return [];\
  const params = [signatures, \{ maxSupportedTransactionVersion: 0 \}];\
  return helius('getTransactions', params) || [];\
\}\
\
function tagLogs(logs = []) \{\
  const s = logs.join('\\n').toLowerCase();\
  const tags = [];\
  for (const k of ['raydium','pump','jupiter','photon','meteora','orca']) \{\
    if (s.includes(k)) tags.push(k.toUpperCase());\
  \}\
  return tags;\
\}\
\
function shortAddr(a)\{ return a.slice(0,4)+'\'85'+a.slice(-4); \}\
\
// ---- UI ----\
const mainKeyboard = Markup.inlineKeyboard([\
  [Markup.button.callback('\uc0\u10133  Add wallet','add'), Markup.button.callback('\u55357 \u56523  List','list')],\
  [Markup.button.callback('\uc0\u10134  Remove','remove')]\
]);\
\
bot.start(async (ctx) => \{\
  getChat(String(ctx.chat.id)); await saveDB();\
  await ctx.reply(\
    `\uc0\u55357 \u56395  Welcome to EdgeMatrix Tracker.\\nTrack Solana wallets and get alerts for new transactions.`,\
    mainKeyboard\
  );\
\});\
\
bot.action('list', async (ctx) => \{\
  const chat = getChat(String(ctx.chat.id));\
  const keys = Object.keys(chat.wallets);\
  await ctx.answerCbQuery();\
  if (!keys.length) return ctx.reply('No wallets yet. Tap "Add wallet".');\
  const lines = keys.map((a,i)=> `$\{i+1\}. \\`$\{a\}\\``).join('\\n');\
  await ctx.reply(`\uc0\u55357 \u56523  Tracked wallets:\\n$\{lines\}`, \{ parse_mode: 'Markdown' \});\
\});\
\
bot.action('add', async (ctx) => \{\
  const chat = getChat(String(ctx.chat.id));\
  chat.mode = 'awaiting_add';\
  await saveDB();\
  await ctx.answerCbQuery();\
  await ctx.reply('Send the Solana wallet address to add (one per message).');\
\});\
\
bot.action('remove', async (ctx) => \{\
  const chat = getChat(String(ctx.chat.id));\
  const keys = Object.keys(chat.wallets);\
  await ctx.answerCbQuery();\
  if (!keys.length) return ctx.reply('No wallets to remove.');\
  const rows = keys.map(a => [Markup.button.callback(shortAddr(a), `rm:$\{a\}`)]);\
  await ctx.reply('Select a wallet to remove:', Markup.inlineKeyboard(rows));\
\});\
\
bot.on('callback_query', async (ctx, next) => \{\
  const data = ctx.callbackQuery.data || '';\
  if (data.startsWith('rm:')) \{\
    const addr = data.slice(3);\
    const chat = getChat(String(ctx.chat.id));\
    delete chat.wallets[addr];\
    await saveDB();\
    await ctx.answerCbQuery('Removed.');\
    return ctx.editMessageText(`Removed $\{addr\}`);\
  \}\
  return next();\
\});\
\
bot.on('text', async (ctx) => \{\
  const chat = getChat(String(ctx.chat.id));\
  if (chat.mode === 'awaiting_add') \{\
    const addr = (ctx.message.text || '').trim();\
    if (!/^[1-9A-HJ-NP-Za-km-z]\{32,44\}$/.test(addr)) \{\
      return ctx.reply('\uc0\u10060  That does not look like a Solana address. Try again.');\
    \}\
    if (!chat.wallets[addr]) chat.wallets[addr] = \{ lastSig: null \};\
    chat.mode = null;\
    await saveDB();\
    await ctx.reply(`\uc0\u9989  Added: \\`$\{addr\}\\`\\nYou will get alerts on new transactions.`, \{ parse_mode:'Markdown' \});\
    return;\
  \}\
\});\
\
// ---- POLLER ----\
async function poll() \{\
  const chatIds = Object.keys(DB.chats || \{\});\
  for (const chatId of chatIds) \{\
    const chat = getChat(chatId);\
    const wallets = Object.keys(chat.wallets);\
    for (const addr of wallets) \{\
      try \{\
        const last = chat.wallets[addr].lastSig;\
        const sigs = await getSignaturesForAddress(addr, null, 10); // newest first\
        if (!sigs || !sigs.length) continue;\
\
        // collect new signatures since last\
        const newOnes = [];\
        for (const s of sigs) \{\
          if (s.signature === last) break;\
          newOnes.push(s.signature);\
        \}\
\
        if (newOnes.length) \{\
          // update pointer to newest\
          chat.wallets[addr].lastSig = sigs[0].signature;\
          await saveDB();\
\
          // fetch details for up to 5 newest to avoid spam\
          const batch = newOnes.slice(0,5).reverse(); // alert oldest->newest\
          const txs = await getTransactions(batch);\
\
          for (const t of txs) \{\
            const sig = t?.transaction?.signatures?.[0];\
            const ts = t?.blockTime ? new Date(t.blockTime*1000).toUTCString() : 'n/a';\
            const logs = t?.meta?.logMessages || [];\
            const tags = tagLogs(logs);\
            const link = `https://solscan.io/tx/$\{sig\}`;\
            const msg =\
              `\uc0\u55357 \u56596  Activity: $\{shortAddr(addr)\}\\n` +\
              `\uc0\u55357 \u56658  $\{ts\}\\n` +\
              `\uc0\u55356 \u57335 \u65039  $\{tags.length? tags.join(', '): 'NO TAGS'\}\\n` +\
              `\uc0\u55357 \u56599  $\{link\}`;\
            await bot.telegram.sendMessage(chatId, msg, \{ disable_web_page_preview: true \});\
          \}\
        \} else if (!last) \{\
          // first run: set latest signature to avoid historical spam\
          chat.wallets[addr].lastSig = sigs[0].signature;\
          await saveDB();\
        \}\
      \} catch (e) \{\
        console.error('poll error', e?.message || e);\
      \}\
    \}\
  \}\
\}\
\
// every 20s; adjust if you hit Helius free-tier limits\
setInterval(poll, 20000);\
bot.launch();\
console.log('\uc0\u9989  EdgeMatrix tracker bot running.');\
\
/* graceful stop */\
process.once('SIGINT', () => bot.stop('SIGINT'));\
process.once('SIGTERM', () => bot.stop('SIGTERM'));\
}