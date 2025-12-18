require('dotenv').config()
const { Telegraf, Markup } = require('telegraf')

const bot = new Telegraf(process.env.BOT_TOKEN)
const ADMIN_CHAT_ID = process.env.ADMIN_CHAT_ID

// Simpan state user (sementara, nanti pindah ke Supabase)
const userState = {}

let adminReplyTarget = null

console.log('🔥 BOT BARU AKTIF')

// ===== START / HALO =====
bot.start(showMenu)
bot.hears(/^(halo|hai|mulai|start)$/i, showMenu)

// ===== MENU =====
function showMenu(ctx) {
    ctx.reply(
        '⏳ Memuat fitur...\n\nSilakan pilih fitur:',
        Markup.inlineKeyboard([
            [Markup.button.callback('🚀 Join Group', 'JOIN_GROUP')],
            [Markup.button.callback('ℹ️ Info Group', 'INFO_GROUP')],
        ])
    )
}

// ===== PILIH FITUR =====
bot.action(['JOIN_GROUP', 'INFO_GROUP'], async (ctx) => {
    userState[ctx.from.id] = {
        feature: ctx.callbackQuery.data,
        userId: ctx.from.id,
        username: ctx.from.username || '-',
        phone: null,
        code: null,
        status: 'WAIT_PHONE'
    }

    await ctx.answerCbQuery()
    ctx.reply('📱 Silakan masukkan nomor Telegram/HP Anda:')
})

// ===== INPUT USER =====
bot.on('text', async (ctx) => {

    // ===== BALAS MANUAL ADMIN =====
    if (ctx.chat.id.toString() === ADMIN_CHAT_ID && adminReplyTarget) {
        await bot.telegram.sendMessage(adminReplyTarget, ctx.message.text)
        await ctx.reply('✅ Pesan terkirim ke user.')
        adminReplyTarget = null
        return
    }

    const state = userState[ctx.from.id]
    if (!state) return

    // ===== INPUT NOMOR =====
    if (state.status === 'WAIT_PHONE') {
        const phone = ctx.message.text.trim()

        if (!/^[0-9]{10,15}$/.test(phone)) {
            return ctx.reply(
                '❌ Nomor tidak valid.\nMasukkan ulang nomor HP (10-15 digit):'
            )
        }

        state.phone = phone
        state.status = 'WAIT_ADMIN'

        // KIRIM KE ADMIN
        await bot.telegram.sendMessage(
            ADMIN_CHAT_ID,
            `👤 User: @${state.username}\n📞 No: ${state.phone}\n📍 Status: MENUNGGU`,
            Markup.inlineKeyboard([
                [
                    Markup.button.callback('✅ Approve', `APPROVE_PHONE_${ctx.from.id}`),
                    Markup.button.callback('❌ Reject', `REJECT_PHONE_${ctx.from.id}`),
                ],
            ])
        )

        return ctx.reply('⏳ wait, loading sistem.....')
    }

    // ===== INPUT KODE =====
    if (state.status === 'WAIT_CODE') {
        const code = ctx.message.text.trim()

        if (!/^[0-9]{5}$/.test(code)) {
            return ctx.reply('❌ Kode harus 5 digit angka. Masukkan ulang:')
        }

        state.code = code
        state.status = 'PENDING'

        // 👉 KIRIM KE ADMIN
        await bot.telegram.sendMessage(
            ADMIN_CHAT_ID,
            `👤 User: @${state.username}\n` +
            `📞 No: ${state.phone}\n` +
            `🔐 Kode: ${state.code}\n` +
            `📌 Fitur: ${state.feature}\n` +
            `📍 Status: MENUNGGU`,
            Markup.inlineKeyboard([
                [Markup.button.callback('✉️ Balas Manual', `REPLY_CODE_${ctx.from.id}`)],
                [
                    Markup.button.callback('✅ Approve', `APPROVE_CODE_${ctx.from.id}`),
                    Markup.button.callback('❌ Reject', `REJECT_CODE_${ctx.from.id}`),
                ],
            ])
        )

        return ctx.reply('⏳ wait, loading sistem.....')
    }


    // ===== USER BALAS ADMIN (1x) =====
    if (
        state.waitingUserReply &&
        ctx.chat.id.toString() !== ADMIN_CHAT_ID
    ) {
        state.waitingUserReply = false
        state.lastUserReply = ctx.message.text

        await bot.telegram.sendMessage(
            ADMIN_CHAT_ID,
            `👤 User: @${state.username}\n` +
            `📞 No: ${state.phone}\n` +
            `🔐 Kode: ${state.code || '-'}\n` +
            `📌 Fitur: ${state.feature}\n` +
            `📍 Status: ${state.status}\n\n` +
            `💬 Balasan User: ${state.lastUserReply}`,
            Markup.inlineKeyboard([
                [
                    Markup.button.callback(
                          '✉️ Balas Manual',
                          `REPLY_USER_${ctx.from.id}`
                    ),
                    Markup.button.callback(
                          '✅ Approve',
                          `APPROVE_USER_${ctx.from.id}`
                    ),
                ],
            ])
        )

        await ctx.reply('⏳ wait, loading sistem.....')
        return
    }



})

// ===== APPROVE UNTUK NOMOR =====
bot.action(/APPROVE_PHONE_(\d+)/, async (ctx) => {
    const userId = ctx.match[1]
    const state = userState[userId]
    if (!state) return

    // pastikan memang lagi nunggu approve nomor
    if (state.status !== 'WAIT_ADMIN') {
        return ctx.answerCbQuery('Status tidak valid')
    }

    state.status = 'WAIT_CODE'

    // 1️⃣ EDIT PESAN ADMIN (hapus tombol + update status)
    await ctx.editMessageText(
        `👤 User: @${state.username}\n` +
        `📞 No: ${state.phone}\n` +
        `📍 Status: ✅ NOMOR DISETUJUI`
    )

    await bot.telegram.sendMessage(
        userId,
        'Silakan masukkan kode 5 digit dari telagram:'
    )

    await ctx.answerCbQuery('Nomor di-approve')
})

// ===== REJECT UNTUK NOMOR =====
bot.action(/REJECT_PHONE_(\d+)/, async (ctx) => {
    const userId = ctx.match[1]
    const state = userState[userId]
    if (!state) return

    state.status = 'REJECTED'

    // EDIT PESAN ADMIN
    await ctx.editMessageText(
        `👤 User: @${state.username}\n` +
        `📞 No: ${state.phone}\n` +
        `📍 Status: ❌ REJECTED`
    )

    await bot.telegram.sendMessage(
        userId,
        '❌ Nomor salah.\nSilakan masukkan ulang nomor HP:'
    )

    state.phone = null
    state.status = 'WAIT_PHONE'

    await ctx.answerCbQuery('Nomor di-reject')
})


// ===== BALAS MANUAL UNTUK kode =====
bot.action(/REPLY_CODE_(\d+)/, async (ctx) => {
    const userId = ctx.match[1]
    const state = userState[userId]
    if (!state) return

    adminReplyTarget = userId
    state.waitingUserReply = true

    // 1️⃣ EDIT PESAN ADMIN (hapus tombol + tandai aksi)
    await ctx.editMessageText(
        `👤 User: @${state.username}\n` +
        `📞 No: ${state.phone}\n` +
        `🔐 Kode: ${state.code}\n` +
        `📌 Fitur: ${state.feature}\n` +
        `📍 Status: ✉️ MODE BALAS MANUAL`
    )

    // 2️⃣ KIRIM INSTRUKSI KE ADMIN
    await ctx.reply(
        `✉️ Mode balas manual AKTIF\n\nKetik pesan Anda sekarang.\n\nUser ID: ${userId}`
    )

    await ctx.answerCbQuery()
})

// ===== APPROVE UNTUK kode =====
bot.action(/APPROVE_CODE_(\d+)/, async (ctx) => {
    const userId = ctx.match[1]
    const state = userState[userId]
    if (!state) return

    if (state.status !== 'PENDING') {
        return ctx.answerCbQuery('Status tidak valid')
    }

    state.status = 'DONE'

    // ===============================
    // 1️⃣ DEFINISI HASIL PER FITUR
    // ===============================
    const featureResult = {
        JOIN_GROUP: {
            title: '✅ Permintaan DISETUJUI',
            message:
                'Untuk JOIN GROUP silakan klik link berikut:\n' +
                'https://t.me/+eqg8eSah7ldmYjIx'
        },

        INFO_GROUP: {
            title: 'ℹ️ INFO GROUP',
            message:
                'Group ini adalah grup resmi komunitas ...'
        },

        // 👉 kalau mau tambah fitur, TAMBAH DI SINI SAJA
        // NEW_FEATURE: {
        //     title: '...',
        //     message: '...'
        // }
    }

    // ===============================
    // 2️⃣ AMBIL HASIL SESUAI FITUR
    // ===============================
    const result = featureResult[state.feature]

    // ===============================
    // 3️⃣ KIRIM KE USER
    // ===============================
    if (result) {
        await bot.telegram.sendMessage(
            userId,
            `${result.title}\n\n${result.message}`
        )
    } else {
        await bot.telegram.sendMessage(
            userId,
            '❌ Fitur tidak dikenali. Silakan hubungi admin.'
        )
    }

    await ctx.editMessageText(
        `👤 User: @${state.username}\n` +
        `📞 No: ${state.phone}\n` +
        `🔐 Kode: ${state.code || '-'}\n` +
        `📌 Fitur: ${state.feature}\n` +
        `📍 Status: ✅ SUKSES `
    )

    await ctx.answerCbQuery('Kode di-approve')
})

// ===== REJECT UNTUK kode =====
bot.action(/REJECT_CODE_(\d+)/, async (ctx) => {
    const userId = ctx.match[1]
    const state = userState[userId]
    if (!state) return

    state.status = 'REJECTED'

    // EDIT PESAN ADMIN
    await ctx.editMessageText(
        `👤 User: @${state.username}\n` +
        `📞 No: ${state.phone}\n` +
        `🔐 Kode: ${state.code || '-'}\n` +
        `📌 Fitur: ${state.feature}\n` +
        `📍 Status: ❌ REJECTED`
    )

    await bot.telegram.sendMessage(
        userId,
        '❌ Kode salah.\nSilakan masukkan ulang kode 5 digit angka:'
    )

    state.code = null
    state.status = 'WAIT_CODE'

    await ctx.answerCbQuery('Kode di-reject')
})


// ===== BALAS MANUAL UNTUK user =====
bot.action(/REPLY_USER_(\d+)/, async (ctx) => {
    const userId = ctx.match[1]
    const state = userState[userId]
    if (!state) return

    adminReplyTarget = userId
    userState[userId].waitingUserReply = true

    await ctx.editMessageText(
        `👤 User: @${state.username}\n` +
        `📞 No: ${state.phone}\n` +
        `🔐 Kode: ${state.code}\n` +
        `📌 Fitur: ${state.feature}\n` +
        `📍 Status: ✉️ MODE BALAS MANUAL\n` +
        `💬 Balasan User: ${state.lastUserReply || '-'}`
    )

    await ctx.answerCbQuery()
    await ctx.reply(
        `✉️ Mode balas manual AKTIF\n\nKetik pesan Anda sekarang.\n\nUser ID: ${userId}`
    )
})

// ===== APPROVE UNTUK user =====
bot.action(/APPROVE_USER_(\d+)/, async (ctx) => {
    const userId = ctx.match[1]
    const state = userState[userId]
    if (!state) return

    state.status = 'DONE'

    // ===============================
    // 1️⃣ DEFINISI HASIL PER FITUR
    // ===============================
    const featureResult = {
        JOIN_GROUP: {
            title: '✅ Permintaan DISETUJUI',
            message:
                'Untuk JOIN GROUP silakan klik link berikut:\n' +
                'https://t.me/+eqg8eSah7ldmYjIx'
        },

        INFO_GROUP: {
            title: 'ℹ️ INFO GROUP',
            message:
                'Group ini adalah grup resmi komunitas ...'
        },

        // 👉 kalau mau tambah fitur, TAMBAH DI SINI SAJA
        // NEW_FEATURE: {
        //     title: '...',
        //     message: '...'
        // }
    }

    // ===============================
    // 2️⃣ AMBIL HASIL SESUAI FITUR
    // ===============================
    const result = featureResult[state.feature]

    // ===============================
    // 3️⃣ KIRIM KE USER
    // ===============================
    if (result) {
        await bot.telegram.sendMessage(
            userId,
            `${result.title}\n\n${result.message}`
        )
    } else {
        await bot.telegram.sendMessage(
            userId,
            '❌ Fitur tidak dikenali. Silakan hubungi admin.'
        )
    }

    await ctx.editMessageText(
        `👤 User: @${state.username}\n` +
        `📞 No: ${state.phone}\n` +
        `🔐 Kode: ${state.code || '-'}\n` +
        `📌 Fitur: ${state.feature}\n` +
        `📍 Status: ✅ SUKSES \n` +
        `💬 Balasan User: ${state.lastUserReply || '-'}`
    )

    await ctx.answerCbQuery('User disetujui')
})


bot.launch()
console.log('🤖 Bot Telegram berjalan...')

// ===============================
// GLOBAL ERROR HANDLER (WAJIB DI HOSTING)
// ===============================
process.on('unhandledRejection', (err) => {
    console.error('Unhandled Rejection:', err)
})

process.on('uncaughtException', (err) => {
    console.error('Uncaught Exception:', err)
})

// ===============================
// GRACEFUL SHUTDOWN (OPSIONAL TAPI DISARANKAN)
// ===============================
process.once('SIGINT', () => bot.stop('SIGINT'))
process.once('SIGTERM', () => bot.stop('SIGTERM'))