/* ==========================================================================
   Barino — Three-role Wholesale Distribution Workspace Runtime
   Dependency-free RTL runtime for standalone/dashboard.html.
   Note: Demo data & sessions are persisted locally in browser storage.
   ========================================================================== */
;(function () {
  'use strict'

  var SESSION_KEY = 'barino.demo.session.v1'
  var WORKSPACE_KEY = 'barino.demo.workspace.v1'
  var DEMO_DELIVERY_OTP = '123456'

  var ROLE_LABELS = {
    WHOLESALE_OWNER: 'صاحب عمده‌فروشی',
    DRIVER: 'راننده',
    SHOPKEEPER: 'مغازه‌دار',
  }

  var HERO_COPIES = {
    WHOLESALE_OWNER:
      'لیست توزیع روزانه بسازید، راننده تخصیص دهید، مغایرت تحویل را ببینید و سررسید چک‌ها را مدیریت کنید.',
    DRIVER:
      'مسیر و سفارش‌های امروز را ببینید، مقدار واقعی تحویل، عکس بار و رسید و امضای دستی مغازه‌دار را ثبت کنید.',
    SHOPKEEPER:
      'بارهای در راه، مقدار تحویلی و اختلاف‌ها، رسیدهای امضاشده و وضعیت چک‌های خود را بررسی کنید.',
  }

  var STATUS_META = {
    DRAFT: { label: 'پیش‌نویس', cls: 'pending' },
    PENDING: { label: 'در انتظار تخصیص', cls: 'pending' },
    ASSIGNED: { label: 'تخصیص‌یافته', cls: 'assigned' },
    PICKED_UP: { label: 'بارگیری‌شده', cls: 'assigned' },
    EN_ROUTE: { label: 'در مسیر', cls: 'en-route' },
    DELIVERED: { label: 'تحویل‌شده', cls: 'delivered' },
    DELIVERED_WITH_DISCREPANCY: { label: 'تحویل با اختلاف', cls: 'discrepancy' },
    FAILED: { label: 'تحویل ناموفق', cls: 'failed' },
  }

  var CHEQUE_STATUS_META = {
    REGISTERED: { label: 'ثبت‌شده', cls: 'pending' },
    IN_COLLECTION: { label: 'در جریان وصول', cls: 'collection' },
    CLEARED: { label: 'پاس‌شده', cls: 'cleared' },
    BOUNCED: { label: 'برگشت‌خورده', cls: 'bounced' },
  }

  /* ------------------------------------------------------------------- utils */

  function $(selector, root) {
    return (root || document).querySelector(selector)
  }

  function $$(selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector))
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
  }

  var FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹'
  var AR_DIGITS = '٠١٢٣٤٥٦٧٨٩'

  function toEnDigits(value) {
    return String(value == null ? '' : value)
      .replace(/[۰-۹]/g, function (d) {
        return String(FA_DIGITS.indexOf(d))
      })
      .replace(/[٠-٩]/g, function (d) {
        return String(AR_DIGITS.indexOf(d))
      })
  }

  function toFaDigits(value) {
    return String(value == null ? '' : value).replace(/[0-9]/g, function (d) {
      return FA_DIGITS.charAt(Number(d))
    })
  }

  function normalizeSearch(value) {
    return toEnDigits(value)
      .replace(/ي/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/ة/g, 'ه')
      .replace(/[٬,]/g, '')
      .trim()
      .replace(/\s+/g, ' ')
      .toLowerCase()
  }

  function normalizeMobile(value) {
    var digits = toEnDigits(value).replace(/\D/g, '')
    if (digits.indexOf('0098') === 0) digits = digits.slice(4)
    else if (digits.indexOf('98') === 0 && digits.length === 12) digits = digits.slice(2)
    if (digits.length === 10 && digits.charAt(0) === '9') digits = '0' + digits
    return digits
  }

  function formatMoneyIRR(amount) {
    var num = Math.round(Number(amount) || 0)
    var formatted = String(num).replace(/\B(?=(\d{3})+(?!\d))/g, '٬')
    return toFaDigits(formatted) + ' ریال'
  }

  function currentTimeLabel() {
    var now = new Date()
    var hh = ('0' + now.getHours()).slice(-2)
    var mm = ('0' + now.getMinutes()).slice(-2)
    return '۱۴۰۵/۰۹/۱۱ · ' + toFaDigits(hh + ':' + mm)
  }

  function makeSealHash(seedText) {
    var hash = 2166136261
    for (var i = 0; i < seedText.length; i += 1) {
      hash ^= seedText.charCodeAt(i)
      hash = (hash * 16777619) >>> 0
    }
    var hex = ('00000000' + hash.toString(16)).slice(-8)
    return 'sha256-' + hex + '…barino'
  }

  function makeSampleSignatureSvgDataUrl() {
    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="110" viewBox="0 0 320 110">' +
      '<rect width="320" height="110" fill="#ffffff"/>' +
      '<path d="M36 74 C58 32, 74 88, 96 52 C112 28, 128 82, 154 58 C178 36, 198 76, 232 48 C252 34, 272 58, 286 44" ' +
      'fill="none" stroke="#08574f" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<line x1="28" y1="88" x2="292" y2="88" stroke="#cbd8d3" stroke-width="1.2" stroke-dasharray="4 4"/>' +
      '</svg>'
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  }

  function makeSamplePhotoDataUrl(kind, code) {
    var isCargo = kind === 'cargo'
    var bg = isCargo ? '#eef8f5' : '#fff8eb'
    var accent = isCargo ? '#0a6a60' : '#b54708'
    var title = isCargo ? 'تصویر بار تحویلی' : 'تصویر رسید کاغذی'
    var sub = (code || 'BRN') + ' · ثبت در محل'
    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180">' +
      '<rect width="320" height="180" rx="10" fill="' + bg + '"/>' +
      '<rect x="14" y="14" width="292" height="152" rx="8" fill="#ffffff" stroke="' + accent + '" stroke-width="1.8" stroke-dasharray="6 4"/>' +
      '<rect x="44" y="42" width="70" height="54" rx="8" fill="' + bg + '" stroke="' + accent + '" stroke-width="2"/>' +
      '<path d="M56 76 L74 58 L92 74 L104 64 L112 76" fill="none" stroke="' + accent + '" stroke-width="2.2" stroke-linejoin="round"/>' +
      '<text x="132" y="64" font-family="Tahoma, sans-serif" font-size="15" font-weight="bold" fill="#10201d">' + title + '</text>' +
      '<text x="132" y="88" font-family="Tahoma, sans-serif" font-size="12" fill="#5b6e69">' + sub + '</text>' +
      '<text x="132" y="124" font-family="Tahoma, sans-serif" font-size="11" fill="' + accent + '">مستند پیوست‌شده در بارینو</text>' +
      '</svg>'
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  }

  /* ----------------------------------------------------------------- session */

  function readSession() {
    try {
      var raw = window.sessionStorage.getItem(SESSION_KEY) || window.localStorage.getItem(SESSION_KEY)
      if (!raw) return null
      var parsed = JSON.parse(raw)
      if (!parsed || !parsed.user || !parsed.user.id) return null
      return parsed
    } catch (e) {
      return null
    }
  }

  function clearSession() {
    try {
      window.sessionStorage.removeItem(SESSION_KEY)
      window.localStorage.removeItem(SESSION_KEY)
    } catch (e) {
      /* ignore */
    }
  }

  /* --------------------------------------------------------------- demo store */

  function createSeedWorkspace() {
    return {
      version: 1,
      shops: [
        {
          id: 'shop_ahmadi',
          name: 'سوپرمارکت احمدی',
          ownerName: 'حسین احمدی',
          mobile: '09127654321',
          address: 'تهران، خیابان ولیعصر، کوچه بهار، پلاک ۱۲',
        },
        {
          id: 'shop_alborz',
          name: 'سوپرمارکت البرز',
          ownerName: 'علی رضایی',
          mobile: '09129876543',
          address: 'تهران، بلوار کشاورز، نبش خیابان فلسطین، پلاک ۴۸',
        },
        {
          id: 'shop_negin',
          name: 'فروشگاه نگین',
          ownerName: 'مهدی ناصری',
          mobile: '09123334455',
          address: 'تهران، خیابان انقلاب، نرسیده به میدان فردوسی، پلاک ۹۱',
        },
      ],
      products: [
        { id: 'prd_oil', name: 'کارتن روغن سرخ‌کردنی', unit: 'کارتن', unitPrice: 1450000 },
        { id: 'prd_rice', name: 'کیسه برنج هاشمی ۱۰ کیلویی', unit: 'کیسه', unitPrice: 1200000 },
        { id: 'prd_pasta', name: 'کارتن ماکارونی ۷۰۰ گرمی', unit: 'کارتن', unitPrice: 680000 },
        { id: 'prd_tea', name: 'بسته چای ممتاز ۵۰۰ گرمی', unit: 'بسته', unitPrice: 420000 },
        { id: 'prd_milk', name: 'شیر پاستوریزه کم‌چرب (شانه)', unit: 'شانه', unitPrice: 310000 },
      ],
      drivers: [
        {
          id: 'drv_karimi',
          name: 'رضا کریمی',
          mobile: '09351234567',
          vehicle: 'وانت نیسان آبی',
          plate: '۴۵ ب ۷۱۲ ایران ۱۱',
          capacityLabel: '۲ تن',
          status: 'ACTIVE',
        },
        {
          id: 'drv_hosseini',
          name: 'مسعود حسینی',
          mobile: '09195556677',
          vehicle: 'کامیونت ایسوزو ۶ تن',
          plate: '۲۸ ع ۳۱۹ ایران ۴۴',
          capacityLabel: '۶ تن',
          status: 'ACTIVE',
        },
      ],
      distributions: [
        {
          id: 'dist_101',
          code: 'BRN-1405-101',
          dateJalali: '۱۴۰۵/۰۹/۱۱',
          monthKey: '۱۴۰۵/۰۹',
          isToday: true,
          wholesalerName: 'پخش محمدی',
          wholesalerMobile: '09121234567',
          shopId: 'shop_ahmadi',
          shopName: 'سوپرمارکت احمدی',
          shopMobile: '09127654321',
          shopAddress: 'تهران، خیابان ولیعصر، کوچه بهار، پلاک ۱۲',
          driverId: 'drv_karimi',
          driverName: 'رضا کریمی',
          driverMobile: '09351234567',
          routeOrder: 1,
          status: 'EN_ROUTE',
          dispatchMode: 'MANUAL',
          rateLocked: true,
          deliveryFee: 1850000,
          items: [
            { name: 'کارتن روغن سرخ‌کردنی', unit: 'کارتن', plannedQty: 10, deliveredQty: null, unitPrice: 1450000 },
            { name: 'کیسه برنج هاشمی ۱۰ کیلویی', unit: 'کیسه', plannedQty: 5, deliveredQty: null, unitPrice: 1200000 },
          ],
          discrepancyReason: '',
          discrepancyNote: '',
          timeline: [
            { label: 'ثبت لیست توزیع توسط عمده‌فروش', at: '۱۴۰۵/۰۹/۱۱ · ۰۸:۱۰' },
            { label: 'تخصیص به راننده (رضا کریمی)', at: '۱۴۰۵/۰۹/۱۱ · ۰۸:۲۵' },
            { label: 'بارگیری از انبار مرکزی', at: '۱۴۰۵/۰۹/۱۱ · ۰۹:۰۰' },
            { label: 'در مسیر مغازه', at: '۱۴۰۵/۰۹/۱۱ · ۰۹:۱۵' },
          ],
          proof: null,
        },
        {
          id: 'dist_102',
          code: 'BRN-1405-102',
          dateJalali: '۱۴۰۵/۰۹/۱۱',
          monthKey: '۱۴۰۵/۰۹',
          isToday: true,
          wholesalerName: 'پخش محمدی',
          wholesalerMobile: '09121234567',
          shopId: 'shop_alborz',
          shopName: 'سوپرمارکت البرز',
          shopMobile: '09129876543',
          shopAddress: 'تهران، بلوار کشاورز، نبش خیابان فلسطین، پلاک ۴۸',
          driverId: 'drv_karimi',
          driverName: 'رضا کریمی',
          driverMobile: '09351234567',
          routeOrder: 2,
          status: 'ASSIGNED',
          dispatchMode: 'AUTO_EXTENSIBLE',
          rateLocked: true,
          deliveryFee: 1400000,
          items: [
            { name: 'کارتن ماکارونی ۷۰۰ گرمی', unit: 'کارتن', plannedQty: 8, deliveredQty: null, unitPrice: 680000 },
            { name: 'بسته چای ممتاز ۵۰۰ گرمی', unit: 'بسته', plannedQty: 12, deliveredQty: null, unitPrice: 420000 },
          ],
          discrepancyReason: '',
          discrepancyNote: '',
          timeline: [
            { label: 'ثبت لیست توزیع توسط عمده‌فروش', at: '۱۴۰۵/۰۹/۱۱ · ۰۸:۳۰' },
            { label: 'تخصیص به راننده (رضا کریمی)', at: '۱۴۰۵/۰۹/۱۱ · ۰۸:۴۵' },
          ],
          proof: null,
        },
        {
          id: 'dist_103',
          code: 'BRN-1405-103',
          dateJalali: '۱۴۰۵/۰۹/۱۰',
          monthKey: '۱۴۰۵/۰۹',
          isToday: false,
          wholesalerName: 'پخش محمدی',
          wholesalerMobile: '09121234567',
          shopId: 'shop_negin',
          shopName: 'فروشگاه نگین',
          shopMobile: '09123334455',
          shopAddress: 'تهران، خیابان انقلاب، نرسیده به میدان فردوسی، پلاک ۹۱',
          driverId: 'drv_karimi',
          driverName: 'رضا کریمی',
          driverMobile: '09351234567',
          routeOrder: 3,
          status: 'DELIVERED_WITH_DISCREPANCY',
          dispatchMode: 'MANUAL',
          rateLocked: true,
          deliveryFee: 1650000,
          items: [
            { name: 'کارتن روغن سرخ‌کردنی', unit: 'کارتن', plannedQty: 6, deliveredQty: 5, unitPrice: 1450000 },
            { name: 'شیر پاستوریزه کم‌چرب (شانه)', unit: 'شانه', plannedQty: 10, deliveredQty: 10, unitPrice: 310000 },
          ],
          discrepancyReason: 'کسری در بارگیری',
          discrepancyNote: 'یک کارتن روغن در انبار جا مانده بود و در فاکتور کسر شد.',
          timeline: [
            { label: 'ثبت لیست توزیع توسط عمده‌فروش', at: '۱۴۰۵/۰۹/۱۰ · ۰۹:۰۰' },
            { label: 'بارگیری و حرکت', at: '۱۴۰۵/۰۹/۱۰ · ۰۹:۴۰' },
            { label: 'تحویل با ثبت اختلاف و امضای دستی مغازه‌دار', at: '۱۴۰۵/۰۹/۱۰ · ۱۱:۲۰' },
          ],
          proof: {
            signerName: 'مهدی ناصری',
            otpVerified: true,
            deliveredAt: '۱۴۰۵/۰۹/۱۰ · ۱۱:۲۰',
            signatureDataUrl: makeSampleSignatureSvgDataUrl(),
            cargoPhotoUrl: makeSamplePhotoDataUrl('cargo', 'BRN-1405-103'),
            receiptPhotoUrl: makeSamplePhotoDataUrl('receipt', 'BRN-1405-103'),
            sealHash: makeSealHash('BRN-1405-103|5|10'),
          },
        },
        {
          id: 'dist_104',
          code: 'BRN-1405-104',
          dateJalali: '۱۴۰۵/۰۹/۱۱',
          monthKey: '۱۴۰۵/۰۹',
          isToday: true,
          wholesalerName: 'پخش محمدی',
          wholesalerMobile: '09121234567',
          shopId: 'shop_ahmadi',
          shopName: 'سوپرمارکت احمدی',
          shopMobile: '09127654321',
          shopAddress: 'تهران، خیابان ولیعصر، کوچه بهار، پلاک ۱۲',
          driverId: '',
          driverName: 'تخصیص‌نشده',
          driverMobile: '',
          routeOrder: 4,
          status: 'PENDING',
          dispatchMode: 'MANUAL',
          rateLocked: true,
          deliveryFee: 950000,
          items: [{ name: 'شیر پاستوریزه کم‌چرب (شانه)', unit: 'شانه', plannedQty: 15, deliveredQty: null, unitPrice: 310000 }],
          discrepancyReason: '',
          discrepancyNote: '',
          timeline: [{ label: 'ثبت لیست توزیع توسط عمده‌فروش (در انتظار تخصیص راننده)', at: '۱۴۰۵/۰۹/۱۱ · ۱۰:۰۰' }],
          proof: null,
        },
        {
          id: 'dist_105',
          code: 'BRN-1405-105',
          dateJalali: '۱۴۰۵/۰۹/۰۹',
          monthKey: '۱۴۰۵/۰۹',
          isToday: false,
          wholesalerName: 'پخش محمدی',
          wholesalerMobile: '09121234567',
          shopId: 'shop_ahmadi',
          shopName: 'سوپرمارکت احمدی',
          shopMobile: '09127654321',
          shopAddress: 'تهران، خیابان ولیعصر، کوچه بهار، پلاک ۱۲',
          driverId: 'drv_hosseini',
          driverName: 'مسعود حسینی',
          driverMobile: '09195556677',
          routeOrder: 5,
          status: 'DELIVERED',
          dispatchMode: 'MANUAL',
          rateLocked: true,
          deliveryFee: 1100000,
          items: [
            { name: 'کارتن ماکارونی ۷۰۰ گرمی', unit: 'کارتن', plannedQty: 12, deliveredQty: 12, unitPrice: 680000 },
            { name: 'بسته چای ممتاز ۵۰۰ گرمی', unit: 'بسته', plannedQty: 8, deliveredQty: 8, unitPrice: 420000 },
          ],
          discrepancyReason: '',
          discrepancyNote: '',
          timeline: [
            { label: 'ثبت لیست توزیع توسط عمده‌فروش', at: '۱۴۰۵/۰۹/۰۹ · ۰۸:۳۰' },
            { label: 'تخصیص به راننده (مسعود حسینی)', at: '۱۴۰۵/۰۹/۰۹ · ۰۹:۰۰' },
            { label: 'تحویل کامل با امضای دستی مغازه‌دار', at: '۱۴۰۵/۰۹/۰۹ · ۱۲:۱۵' },
          ],
          proof: {
            signerName: 'حسین احمدی',
            otpVerified: true,
            deliveredAt: '۱۴۰۵/۰۹/۰۹ · ۱۲:۱۵',
            signatureDataUrl: makeSampleSignatureSvgDataUrl(),
            cargoPhotoUrl: makeSamplePhotoDataUrl('cargo', 'BRN-1405-105'),
            receiptPhotoUrl: makeSamplePhotoDataUrl('receipt', 'BRN-1405-105'),
            sealHash: makeSealHash('BRN-1405-105|12|8'),
          },
        },
      ],
      cheques: [
        {
          id: 'chq_98123456',
          serial: '98123456',
          bank: 'بانک ملت',
          amount: 150000000,
          issueDate: '۱۴۰۵/۰۸/۰۷',
          dueDate: '۱۴۰۵/۰۹/۱۴',
          daysUntilDue: 3,
          shopId: 'shop_ahmadi',
          shopName: 'سوپرمارکت احمدی',
          shopMobile: '09127654321',
          wholesalerName: 'پخش محمدی',
          status: 'IN_COLLECTION',
          bouncedReason: '',
          shopkeeperConfirmed: true,
          reminders: [],
          events: [
            { label: 'ثبت چک دریافتی (۱۵۰٬۰۰۰٬۰۰۰ ریال)', at: '۱۴۰۵/۰۸/۰۷ · ۱۴:۱۰' },
            { label: 'ارائه به بانک (در جریان وصول)', at: '۱۴۰۵/۰۹/۱۱ · ۰۹:۰۰' },
          ],
        },
        {
          id: 'chq_44556677',
          serial: '44556677',
          bank: 'بانک صادرات',
          amount: 85000000,
          issueDate: '۱۴۰۵/۰۷/۳۰',
          dueDate: '۱۴۰۵/۰۹/۰۲',
          daysUntilDue: -9,
          shopId: 'shop_negin',
          shopName: 'فروشگاه نگین',
          shopMobile: '09123334455',
          wholesalerName: 'پخش محمدی',
          status: 'CLEARED',
          bouncedReason: '',
          shopkeeperConfirmed: true,
          reminders: ['۱۴۰۵/۰۸/۲۹ · یادآوری سررسید به فروشگاه نگین'],
          events: [
            { label: 'ثبت چک دریافتی', at: '۱۴۰۵/۰۷/۳۰ · ۱۱:۲۰' },
            { label: 'پاس‌شدن چک در بانک (CLEARED)', at: '۱۴۰۵/۰۹/۰۲ · ۱۶:۰۰' },
          ],
        },
        {
          id: 'chq_77889900',
          serial: '77889900',
          bank: 'بانک ملی',
          amount: 62000000,
          issueDate: '۱۴۰۵/۰۷/۱۸',
          dueDate: '۱۴۰۵/۰۸/۲۸',
          daysUntilDue: -14,
          shopId: 'shop_alborz',
          shopName: 'سوپرمارکت البرز',
          shopMobile: '09129876543',
          wholesalerName: 'پخش محمدی',
          status: 'BOUNCED',
          bouncedReason: 'کسری موجودی حساب در تاریخ سررسید',
          shopkeeperConfirmed: false,
          reminders: ['۱۴۰۵/۰۸/۲۵ · یادآوری سررسید به سوپرمارکت البرز'],
          events: [
            { label: 'ثبت چک دریافتی', at: '۱۴۰۵/۰۷/۱۸ · ۱۳:۰۰' },
            { label: 'برگشت‌خوردن چک (BOUNCED): کسری موجودی', at: '۱۴۰۵/۰۸/۲۸ · ۱۵:۴۰' },
          ],
        },
        {
          id: 'chq_55667788',
          serial: '55667788',
          bank: 'بانک تجارت',
          amount: 95000000,
          issueDate: '۱۴۰۵/۰۹/۱۰',
          dueDate: '۱۴۰۵/۰۹/۲۵',
          daysUntilDue: 14,
          shopId: 'shop_ahmadi',
          shopName: 'سوپرمارکت احمدی',
          shopMobile: '09127654321',
          wholesalerName: 'پخش محمدی',
          status: 'REGISTERED',
          bouncedReason: '',
          shopkeeperConfirmed: false,
          reminders: [],
          events: [{ label: 'ثبت چک جدید توسط عمده‌فروش', at: '۱۴۰۵/۰۹/۱۰ · ۱۶:۲۰' }],
        },
      ],
    }
  }

  function loadWorkspace() {
    try {
      var raw = window.localStorage.getItem(WORKSPACE_KEY)
      if (!raw) {
        var seeded = createSeedWorkspace()
        saveWorkspace(seeded)
        return seeded
      }
      var parsed = JSON.parse(raw)
      if (!parsed || !Array.isArray(parsed.distributions) || !Array.isArray(parsed.cheques)) {
        var reset = createSeedWorkspace()
        saveWorkspace(reset)
        return reset
      }
      return parsed
    } catch (e) {
      return createSeedWorkspace()
    }
  }

  function saveWorkspace(store) {
    try {
      window.localStorage.setItem(WORKSPACE_KEY, JSON.stringify(store))
    } catch (e) {
      /* ignore */
    }
  }

  /* Extensible Auto-Dispatch strategy hook (BF-10 / AGENTS.md §8.2) */
  var DispatcherStrategy = {
    suggestDriver: function (store) {
      var activeDrivers = (store.drivers || []).filter(function (d) {
        return d.status === 'ACTIVE'
      })
      if (!activeDrivers.length) return null

      var scored = activeDrivers.map(function (driver) {
        var openCount = (store.distributions || []).filter(function (d) {
          return (
            d.driverId === driver.id &&
            d.status !== 'DELIVERED' &&
            d.status !== 'DELIVERED_WITH_DISCREPANCY' &&
            d.status !== 'FAILED'
          )
        }).length
        return { driver: driver, openCount: openCount }
      })

      scored.sort(function (a, b) {
        return a.openCount - b.openCount
      })

      return {
        driver: scored[0].driver,
        openCount: scored[0].openCount,
        reason:
          'پیشنهاد خودکار بر اساس کمترین بار کاری فعال (' +
          toFaDigits(scored[0].openCount) +
          ' ایستگاه باز) و خودروی آماده (' +
          scored[0].driver.vehicle +
          ')',
      }
    },
  }

  /* ------------------------------------------------------------- role scopes */

  function visibleDistributionsForUser(store, user) {
    var all = store.distributions || []
    if (user.accountType === 'WHOLESALE_OWNER') return all
    if (user.accountType === 'DRIVER') {
      var drvMobile = normalizeMobile(user.mobile)
      var mine = all.filter(function (d) {
        return normalizeMobile(d.driverMobile) === drvMobile
      })
      return mine.length ? mine : all.filter(function (d) { return Boolean(d.driverId) })
    }
    if (user.accountType === 'SHOPKEEPER') {
      var shopMobile = normalizeMobile(user.mobile)
      var myShop = all.filter(function (d) {
        return normalizeMobile(d.shopMobile) === shopMobile
      })
      return myShop.length ? myShop : all
    }
    return all
  }

  function visibleChequesForUser(store, user) {
    var all = store.cheques || []
    if (user.accountType === 'WHOLESALE_OWNER') return all
    if (user.accountType === 'SHOPKEEPER') {
      var shopMobile = normalizeMobile(user.mobile)
      var mine = all.filter(function (c) {
        return normalizeMobile(c.shopMobile) === shopMobile
      })
      return mine.length ? mine : all
    }
    return []
  }

  function visibleShopsForUser(store, user) {
    var allShops = store.shops || []
    if (user.accountType === 'WHOLESALE_OWNER') return allShops
    if (user.accountType === 'DRIVER') {
      var dists = visibleDistributionsForUser(store, user)
      var shopIds = {}
      dists.forEach(function (d) {
        if (d.shopId) shopIds[d.shopId] = true
      })
      var matched = allShops.filter(function (s) {
        return shopIds[s.id]
      })
      return matched.length ? matched : allShops
    }
    var shopMobile = normalizeMobile(user.mobile)
    var own = allShops.filter(function (s) {
      return normalizeMobile(s.mobile) === shopMobile
    })
    return own.length ? own : allShops.slice(0, 1)
  }

  function tabsForRole(role) {
    if (role === 'WHOLESALE_OWNER') {
      return [
        { id: 'owner-distributions', label: 'لیست توزیع روزانه' },
        { id: 'owner-drivers', label: 'رانندگان و تخصیص' },
        { id: 'shared-shops', label: 'مغازه‌ها' },
        { id: 'owner-cheques', label: 'چک‌ها و سررسید' },
        { id: 'shared-reports', label: 'گزارش روزانه و ماهانه' },
      ]
    }
    if (role === 'DRIVER') {
      return [
        { id: 'driver-route', label: 'مسیر و سفارش‌های امروز' },
        { id: 'driver-delivery', label: 'ثبت تحویل و امضا' },
        { id: 'shared-shops', label: 'مغازه‌ها' },
        { id: 'shared-reports', label: 'گزارش عملکرد من' },
      ]
    }
    return [
      { id: 'shopkeeper-deliveries', label: 'بارهای در راه و تحویلی' },
      { id: 'shopkeeper-cheques', label: 'چک‌های من' },
      { id: 'shared-shops', label: 'پروفایل فروشگاه' },
      { id: 'shared-reports', label: 'گزارش خرید و اختلاف‌ها' },
    ]
  }

  function computeDiscrepancyStats(dist) {
    var plannedTotal = 0
    var deliveredTotal = 0
    var diffCount = 0
    ;(dist.items || []).forEach(function (item) {
      var p = Number(item.plannedQty) || 0
      var d = item.deliveredQty == null ? p : Number(item.deliveredQty)
      plannedTotal += p
      deliveredTotal += d
      if (d !== p) diffCount += Math.abs(p - d)
    })
    return {
      plannedTotal: plannedTotal,
      deliveredTotal: deliveredTotal,
      diffUnits: diffCount,
      hasDiscrepancy: deliveredTotal !== plannedTotal || diffCount > 0,
    }
  }

  function statusBadgeHtml(status, map) {
    var meta = (map || STATUS_META)[status] || { label: status, cls: 'pending' }
    return '<span class="status-badge status-badge--' + escapeHtml(meta.cls) + '">' + escapeHtml(meta.label) + '</span>'
  }

  /* ------------------------------------------------------------------- main */

  function initDashboard() {
    if (!document.body.classList.contains('dash')) return

    var session = readSession()
    if (!session || !session.user) {
      window.location.replace('login.html')
      return
    }

    var user = session.user
    var name = user.fullName || 'کاربر بارینو'
    var store = loadWorkspace()

    // Populate header & hero
    var setName = $('#welcome-name')
    if (setName) setName.textContent = name.split(' ')[0] || name

    var headerName = $('#header-name')
    if (headerName) headerName.textContent = name

    var headerMobile = $('#header-mobile')
    if (headerMobile) headerMobile.textContent = toFaDigits(user.mobile)

    var avatar = $('#avatar')
    if (avatar) avatar.textContent = name.trim().charAt(0) || 'ب'

    var rolePill = $('#role-pill')
    if (rolePill) rolePill.textContent = ROLE_LABELS[user.accountType] || 'کاربر بارینو'

    var heroCopy = $('#hero-copy')
    if (heroCopy) {
      heroCopy.textContent = HERO_COPIES[user.accountType] || 'به دفتر کار بارینو خوش آمدید.'
    }

    $$('[data-role]').forEach(function (element) {
      element.hidden = element.getAttribute('data-role') !== user.accountType
    })

    var logout = $('#logout')
    function performLogout() {
      clearSession()
      window.location.replace('login.html')
    }
    if (logout) {
      logout.addEventListener('click', performLogout)
    }

    // Populate sidebar user card & role-specific menu visibility
    var sbUserName = $('#sidebar-user-name')
    if (sbUserName) sbUserName.textContent = name
    var sbUserMobile = $('#sidebar-user-mobile')
    if (sbUserMobile) sbUserMobile.textContent = toFaDigits(user.mobile)
    var sbAvatar = $('#sidebar-avatar')
    if (sbAvatar) sbAvatar.textContent = name.trim().charAt(0) || 'ب'
    var sbRoleLabel = $('#sidebar-role-label')
    if (sbRoleLabel) sbRoleLabel.textContent = ROLE_LABELS[user.accountType] || 'کاربر بارینو'
    var sbLogoutBtn = $('#sidebar-logout-btn')
    if (sbLogoutBtn) sbLogoutBtn.addEventListener('click', performLogout)
    var sbChequesItem = $('#sidebar-item-cheques')
    if (sbChequesItem) sbChequesItem.hidden = user.accountType === 'DRIVER'

    var initialCollapsed = false
    try {
      initialCollapsed = window.localStorage.getItem('barino.ui.sidebarCollapsed') === '1'
    } catch (e) {
      initialCollapsed = false
    }

    // Application state
    var roleTabs = tabsForRole(user.accountType)
    var state = {
      activeTab: roleTabs[0].id,
      activeSidebarKey: 'overview',
      sidebarCollapsed: initialCollapsed,
      sidebarMobileOpen: false,
      globalQuery: '',
      listSearch: '',
      listFilter: 'ALL',
      chequeSearch: '',
      chequeFilter: 'ALL',
      driverSearch: '',
      shopSearch: '',
      reportPeriod: 'DAILY',
      selectedDistId: null,
      selectedChequeId: null,
      selectedDriverId: null,
      selectedShopId: null,
      showNewDistForm: false,
      showNewChequeForm: false,
      draftItems: [],
      distDraft: {
        shopName: '',
        pendingItemName: '',
        pendingItemQty: '10',
        selectedDriverId: '',
      },
      autoDispatchSuggestion: null,
      deliveryDraft: null,
    }

    var initialDists = visibleDistributionsForUser(store, user)
    if (initialDists.length) state.selectedDistId = initialDists[0].id
    var initialCheques = visibleChequesForUser(store, user)
    if (initialCheques.length) state.selectedChequeId = initialCheques[0].id
    if (store.drivers && store.drivers.length) state.selectedDriverId = store.drivers[0].id
    var initialShops = visibleShopsForUser(store, user)
    if (initialShops.length) state.selectedShopId = initialShops[0].id

    var dashShell = $('#dash-shell')
    var sidebarToggleBtn = $('#sidebar-toggle')
    var mobileSidebarOpenBtn = $('#mobile-sidebar-open')
    var sidebarMobileCloseBtn = $('#sidebar-mobile-close')
    var sidebarBackdrop = $('#sidebar-backdrop')
    var alertBox = $('#workspace-alert')
    var tabsNav = $('#workspace-tabs')
    var primaryEl = $('#workspace-primary')
    var detailEl = $('#detail-panel')
    var layoutEl = $('#workspace-layout')
    var globalSearchInput = $('#global-search')
    var globalSearchClear = $('#global-search-clear')
    var globalSearchResults = $('#global-search-results')

    function showNotice(variant, title, text) {
      if (!alertBox) return
      alertBox.className = 'alert alert--' + variant
      alertBox.innerHTML =
        '<div class="alert-content"><strong>' +
        escapeHtml(title) +
        '</strong><p>' +
        escapeHtml(text) +
        '</p></div>'
      alertBox.hidden = false
    }

    function hideNotice() {
      if (!alertBox) return
      alertBox.hidden = true
      alertBox.innerHTML = ''
    }

    function resetDeliveryDraftForStop(stop) {
      if (!stop) {
        state.deliveryDraft = null
        return
      }
      state.deliveryDraft = {
        stopId: stop.id,
        qtys: (stop.items || []).map(function (it) {
          return it.deliveredQty == null ? Number(it.plannedQty) : Number(it.deliveredQty)
        }),
        discrepancyReason: stop.discrepancyReason || '',
        discrepancyNote: stop.discrepancyNote || '',
        otpVerified: Boolean(stop.proof && stop.proof.otpVerified),
        otpMessage: '',
        otpError: '',
        signerName: (stop.proof && stop.proof.signerName) || stop.shopName || '',
        cargoPhotoUrl: (stop.proof && stop.proof.cargoPhotoUrl) || '',
        receiptPhotoUrl: (stop.proof && stop.proof.receiptPhotoUrl) || '',
        signatureDataUrl: (stop.proof && stop.proof.signatureDataUrl) || '',
        strokes: [],
      }
    }

    function selectDistribution(id, targetTab) {
      state.selectedDistId = id
      if (targetTab) {
        state.activeTab = targetTab
        state.activeSidebarKey = sidebarKeyForTab(targetTab)
      }
      var stop = (store.distributions || []).filter(function (d) {
        return d.id === id
      })[0]
      resetDeliveryDraftForStop(stop)
      renderAll()
      if (detailEl && detailEl.scrollIntoView) {
        detailEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      }
    }

    /* ---------------------------------------------------------- global search */

    function buildGlobalResults(query) {
      var q = normalizeSearch(query)
      if (!q) return []

      var results = []
      var dists = visibleDistributionsForUser(store, user)
      dists.forEach(function (d) {
        var hay = normalizeSearch(
          [
            d.code,
            d.shopName,
            d.shopAddress,
            d.driverName,
            d.wholesalerName,
            (d.items || [])
              .map(function (it) {
                return it.name
              })
              .join(' '),
          ].join(' ')
        )
        if (hay.indexOf(q) !== -1) {
          results.push({
            kind: 'DIST',
            id: d.id,
            title: d.code + ' — ' + d.shopName,
            subtitle:
              'راننده: ' +
              (d.driverName || 'تخصیص‌نشده') +
              ' · ' +
              toFaDigits((d.items || []).length) +
              ' قلم کالا',
            typeLabel: 'سفارش توزیع',
          })
        }
      })

      if (user.accountType === 'WHOLESALE_OWNER') {
        ;(store.drivers || []).forEach(function (drv) {
          var hay = normalizeSearch([drv.name, drv.mobile, drv.vehicle, drv.plate].join(' '))
          if (hay.indexOf(q) !== -1) {
            results.push({
              kind: 'DRIVER',
              id: drv.id,
              title: drv.name,
              subtitle: drv.vehicle + ' · ' + drv.plate,
              typeLabel: 'راننده',
            })
          }
        })
      }

      var cheques = visibleChequesForUser(store, user)
      cheques.forEach(function (c) {
        var hay = normalizeSearch([c.serial, c.bank, c.shopName, c.amount, c.dueDate].join(' '))
        if (hay.indexOf(q) !== -1) {
          results.push({
            kind: 'CHEQUE',
            id: c.id,
            title: 'چک ' + toFaDigits(c.serial) + ' — ' + c.shopName,
            subtitle: c.bank + ' · ' + formatMoneyIRR(c.amount) + ' · سررسید ' + c.dueDate,
            typeLabel: 'چک',
          })
        }
      })

      return results
    }

    function renderGlobalSearchResults() {
      if (!globalSearchResults || !globalSearchClear) return
      var q = state.globalQuery
      globalSearchClear.hidden = !q.trim()

      if (!q.trim()) {
        globalSearchResults.hidden = true
        globalSearchResults.innerHTML = ''
        return
      }

      var hits = buildGlobalResults(q)
      globalSearchResults.hidden = false

      if (!hits.length) {
        globalSearchResults.innerHTML =
          '<div class="empty-state" style="padding:14px">' +
          '<span>موردی با عبارت «' +
          escapeHtml(q) +
          '» پیدا نشد.</span>' +
          '</div>'
        return
      }

      globalSearchResults.innerHTML = hits
        .map(function (hit) {
          return (
            '<button type="button" class="search-result-item" data-search-kind="' +
            escapeHtml(hit.kind) +
            '" data-search-id="' +
            escapeHtml(hit.id) +
            '">' +
            '<span><strong>' +
            escapeHtml(hit.title) +
            '</strong><span>' +
            escapeHtml(hit.subtitle) +
            '</span></span>' +
            '<span class="search-result-type">' +
            escapeHtml(hit.typeLabel) +
            '</span></button>'
          )
        })
        .join('')

      $$('.search-result-item', globalSearchResults).forEach(function (btn) {
        btn.addEventListener('click', function () {
          var kind = btn.getAttribute('data-search-kind')
          var id = btn.getAttribute('data-search-id')
          globalSearchResults.hidden = true
          if (kind === 'DIST') {
            var targetTab =
              user.accountType === 'WHOLESALE_OWNER'
                ? 'owner-distributions'
                : user.accountType === 'DRIVER'
                  ? 'driver-route'
                  : 'shopkeeper-deliveries'
            selectDistribution(id, targetTab)
          } else if (kind === 'DRIVER') {
            state.selectedDriverId = id
            state.activeTab = 'owner-drivers'
            state.activeSidebarKey = sidebarKeyForTab(state.activeTab)
            renderAll()
            if (detailEl) detailEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
          } else if (kind === 'CHEQUE') {
            state.selectedChequeId = id
            state.activeTab = user.accountType === 'WHOLESALE_OWNER' ? 'owner-cheques' : 'shopkeeper-cheques'
            state.activeSidebarKey = sidebarKeyForTab(state.activeTab)
            renderAll()
            if (detailEl) detailEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
          }
        })
      })
    }

    if (globalSearchInput) {
      globalSearchInput.addEventListener('input', function () {
        state.globalQuery = globalSearchInput.value
        renderGlobalSearchResults()
      })
    }

    if (globalSearchClear) {
      globalSearchClear.addEventListener('click', function () {
        state.globalQuery = ''
        if (globalSearchInput) globalSearchInput.value = ''
        renderGlobalSearchResults()
      })
    }

    /* ---------------------------------------------------------- shortcut cards */

    $$('[data-open-tab]').forEach(function (anchor) {
      anchor.addEventListener('click', function (event) {
        event.preventDefault()
        var target = anchor.getAttribute('data-open-tab')
        if (!target) return
        state.activeTab = target
        state.activeSidebarKey = sidebarKeyForTab(target)
        renderAll()
        var panel = $('#workspace-panel')
        if (panel && panel.scrollIntoView) panel.scrollIntoView({ behavior: 'smooth', block: 'start' })
      })
    })

    /* ----------------------------------------------------- sidebar & drawer UI */

    function sidebarKeyForTab(tabId) {
      if (tabId === 'owner-distributions') return 'distributions'
      if (tabId === 'owner-drivers') return 'route'
      if (tabId === 'owner-cheques' || tabId === 'shopkeeper-cheques') return 'cheques'
      if (tabId === 'driver-route') return state.listFilter === 'OPEN' ? 'route' : 'distributions'
      if (tabId === 'driver-delivery') return 'delivery'
      if (tabId === 'shopkeeper-deliveries') {
        if (state.listFilter === 'INCOMING') return 'route'
        if (state.listFilter === 'DONE') return 'delivery'
        return 'distributions'
      }
      if (tabId === 'shared-shops') return 'shops'
      if (tabId === 'shared-reports') return 'reports'
      return 'overview'
    }

    function applySidebarShellClasses() {
      if (dashShell) {
        dashShell.classList.toggle('is-collapsed', Boolean(state.sidebarCollapsed))
        dashShell.classList.toggle('is-mobile-open', Boolean(state.sidebarMobileOpen))
      }
      if (sidebarToggleBtn) {
        sidebarToggleBtn.setAttribute('aria-expanded', state.sidebarCollapsed ? 'false' : 'true')
        sidebarToggleBtn.setAttribute(
          'aria-label',
          state.sidebarCollapsed ? 'بازکردن منوی کناری' : 'جمع‌کردن منوی کناری'
        )
      }
      if (mobileSidebarOpenBtn) {
        mobileSidebarOpenBtn.setAttribute('aria-expanded', state.sidebarMobileOpen ? 'true' : 'false')
      }
      if (sidebarBackdrop) {
        sidebarBackdrop.hidden = !state.sidebarMobileOpen
      }
    }

    function closeMobileDrawer() {
      if (!state.sidebarMobileOpen) return
      state.sidebarMobileOpen = false
      applySidebarShellClasses()
    }

    if (sidebarToggleBtn) {
      sidebarToggleBtn.addEventListener('click', function () {
        state.sidebarCollapsed = !state.sidebarCollapsed
        try {
          window.localStorage.setItem('barino.ui.sidebarCollapsed', state.sidebarCollapsed ? '1' : '0')
        } catch (e) {
          /* ignore */
        }
        applySidebarShellClasses()
      })
    }

    if (mobileSidebarOpenBtn) {
      mobileSidebarOpenBtn.addEventListener('click', function () {
        state.sidebarMobileOpen = true
        applySidebarShellClasses()
      })
    }

    if (sidebarMobileCloseBtn) {
      sidebarMobileCloseBtn.addEventListener('click', closeMobileDrawer)
    }

    if (sidebarBackdrop) {
      sidebarBackdrop.addEventListener('click', closeMobileDrawer)
    }

    function syncSidebarIndicators() {
      var dists = visibleDistributionsForUser(store, user)
      var cheques = visibleChequesForUser(store, user)
      var shops = visibleShopsForUser(store, user)

      var distBadge = $('#sidebar-badge-dist')
      if (distBadge) distBadge.textContent = toFaDigits(dists.length)

      var routeBadge = $('#sidebar-badge-route')
      if (routeBadge) {
        var routeCount =
          user.accountType === 'WHOLESALE_OWNER'
            ? (store.drivers || []).length
            : dists.filter(function (d) {
                return d.status !== 'DELIVERED' && d.status !== 'DELIVERED_WITH_DISCREPANCY'
              }).length
        routeBadge.textContent = toFaDigits(routeCount)
      }

      var shopsBadge = $('#sidebar-badge-shops')
      if (shopsBadge) shopsBadge.textContent = toFaDigits(shops.length)

      var chequesBadge = $('#sidebar-badge-cheques')
      if (chequesBadge) chequesBadge.textContent = toFaDigits(cheques.length)

      var activeKey = state.activeSidebarKey || sidebarKeyForTab(state.activeTab)
      $$('[data-sidebar-item]').forEach(function (btn) {
        var isCurr = btn.getAttribute('data-sidebar-item') === activeKey
        btn.classList.toggle('is-active', isCurr)
        if (isCurr) btn.setAttribute('aria-current', 'page')
        else btn.removeAttribute('aria-current')
      })

      var titleMap = {
        overview: 'نمای کلی',
        'owner-distributions': 'لیست توزیع روزانه',
        'owner-drivers': 'رانندگان و مسیرها',
        'owner-cheques': 'چک‌ها و سررسید',
        'driver-route': 'مسیر و سفارش‌های امروز',
        'driver-delivery': 'ثبت تحویل و امضا',
        'shopkeeper-deliveries': 'بارهای در راه و تحویلی',
        'shopkeeper-cheques': 'چک‌های من',
        'shared-shops': user.accountType === 'SHOPKEEPER' ? 'پروفایل فروشگاه' : 'مغازه‌ها',
        'shared-reports': 'گزارش روزانه و ماهانه',
      }
      var crumbTitle = $('#topbar-section-title')
      if (crumbTitle) {
        crumbTitle.textContent =
          activeKey === 'overview' ? 'نمای کلی' : titleMap[state.activeTab] || 'داشبورد'
      }
    }

    function handleSidebarNavigation(key) {
      hideNotice()
      state.activeSidebarKey = key
      closeMobileDrawer()

      if (key === 'overview') {
        state.listFilter = 'ALL'
        state.activeTab = roleTabs[0].id
        renderAll()
        var heroEl = $('#dash-hero')
        if (heroEl && heroEl.scrollIntoView) heroEl.scrollIntoView({ behavior: 'smooth', block: 'start' })
        return
      }

      if (key === 'distributions') {
        state.listFilter = 'ALL'
        state.activeTab =
          user.accountType === 'WHOLESALE_OWNER'
            ? 'owner-distributions'
            : user.accountType === 'DRIVER'
              ? 'driver-route'
              : 'shopkeeper-deliveries'
      } else if (key === 'route') {
        if (user.accountType === 'WHOLESALE_OWNER') {
          state.activeTab = 'owner-drivers'
        } else if (user.accountType === 'DRIVER') {
          state.activeTab = 'driver-route'
          state.listFilter = 'OPEN'
        } else {
          state.activeTab = 'shopkeeper-deliveries'
          state.listFilter = 'INCOMING'
        }
      } else if (key === 'delivery') {
        var visibleDists = visibleDistributionsForUser(store, user)
        if (user.accountType === 'DRIVER') {
          state.activeTab = 'driver-delivery'
          state.listFilter = 'ALL'
          var firstPending = visibleDists.filter(function (d) {
            return d.status !== 'DELIVERED' && d.status !== 'DELIVERED_WITH_DISCREPANCY'
          })[0]
          if (firstPending) {
            state.selectedDistId = firstPending.id
            resetDeliveryDraftForStop(firstPending)
          }
        } else if (user.accountType === 'WHOLESALE_OWNER') {
          state.activeTab = 'owner-distributions'
          var withProof = visibleDists.filter(function (d) {
            return Boolean(d.proof)
          })[0]
          if (withProof) state.selectedDistId = withProof.id
        } else {
          state.activeTab = 'shopkeeper-deliveries'
          state.listFilter = 'DONE'
          var doneShopStop = visibleDists.filter(function (d) {
            return Boolean(d.proof)
          })[0]
          if (doneShopStop) state.selectedDistId = doneShopStop.id
        }
      } else if (key === 'shops') {
        state.activeTab = 'shared-shops'
      } else if (key === 'cheques') {
        if (user.accountType === 'DRIVER') return
        state.activeTab = user.accountType === 'WHOLESALE_OWNER' ? 'owner-cheques' : 'shopkeeper-cheques'
      } else if (key === 'reports') {
        state.activeTab = 'shared-reports'
        state.reportPeriod = 'DAILY'
      }

      renderAll()
      var panel = $('#workspace-panel')
      if (panel && panel.scrollIntoView) panel.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }

    $$('[data-sidebar-item]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-sidebar-item')
        if (key) handleSidebarNavigation(key)
      })
    })

    /* -------------------------------------------------------------- render tabs */

    function renderTabs() {
      if (!tabsNav) return
      tabsNav.innerHTML = roleTabs
        .map(function (tab) {
          var activeCls = tab.id === state.activeTab ? ' is-active' : ''
          return (
            '<button type="button" class="workspace-tab' +
            activeCls +
            '" data-tab-id="' +
            escapeHtml(tab.id) +
            '">' +
            escapeHtml(tab.label) +
            '</button>'
          )
        })
        .join('')

      $$('.workspace-tab', tabsNav).forEach(function (btn) {
        btn.addEventListener('click', function () {
          state.activeTab = btn.getAttribute('data-tab-id')
          state.activeSidebarKey = sidebarKeyForTab(state.activeTab)
          hideNotice()
          renderAll()
        })
      })
    }

    /* ------------------------------------------- OWNER: Daily Distribution List */

    function renderOwnerDistributions() {
      layoutEl.classList.remove('is-full')
      detailEl.hidden = false

      var dists = visibleDistributionsForUser(store, user)
      var q = normalizeSearch(state.listSearch)
      var filtered = dists.filter(function (d) {
        if (state.listFilter === 'DISCREPANCY' && d.status !== 'DELIVERED_WITH_DISCREPANCY') return false
        if (
          state.listFilter !== 'ALL' &&
          state.listFilter !== 'DISCREPANCY' &&
          d.status !== state.listFilter
        ) {
          return false
        }
        if (!q) return true
        var hay = normalizeSearch(
          [
            d.code,
            d.shopName,
            d.driverName,
            (d.items || [])
              .map(function (it) {
                return it.name
              })
              .join(' '),
          ].join(' ')
        )
        return hay.indexOf(q) !== -1
      })

      if (
        (!state.selectedDistId ||
          !dists.some(function (d) {
            return d.id === state.selectedDistId
          })) &&
        filtered.length
      ) {
        state.selectedDistId = filtered[0].id
      }

      var formHtml = ''
      if (state.showNewDistForm) {
        var shopOptionsHtml = (store.shops || [])
          .map(function (s) {
            return (
              '<button type="button" class="filter-pill" role="option" data-pick-shop="' +
              escapeHtml(s.name) +
              '">' +
              escapeHtml(s.name) +
              '</button>'
            )
          })
          .join('')

        var productOptions = (store.products || [])
          .map(function (p) {
            return '<option value="' + escapeHtml(p.name) + '"></option>'
          })
          .join('')

        var driverOptions =
          '<option value="">انتخاب راننده (یا تخصیص بعدی)</option>' +
          (store.drivers || [])
            .map(function (drv) {
              return (
                '<option value="' +
                escapeHtml(drv.id) +
                '"' +
                (state.distDraft.selectedDriverId === drv.id ? ' selected' : '') +
                '>' +
                escapeHtml(drv.name + ' (' + drv.vehicle + ')') +
                '</option>'
              )
            })
            .join('')

        var draftTable = state.draftItems.length
          ? '<table class="item-table"><thead><tr><th>کالا</th><th>تعداد درخواستی</th><th>حذف</th></tr></thead><tbody>' +
            state.draftItems
              .map(function (it, idx) {
                return (
                  '<tr><td>' +
                  escapeHtml(it.name) +
                  '</td><td>' +
                  toFaDigits(it.plannedQty) +
                  ' ' +
                  escapeHtml(it.unit || 'عدد') +
                  '</td><td><button type="button" class="btn btn--soft btn--sm" data-remove-draft-item="' +
                  idx +
                  '">حذف</button></td></tr>'
                )
              })
              .join('') +
            '</tbody></table>'
          : ''

        var autoBox = state.autoDispatchSuggestion
          ? '<div class="auto-dispatch-box">' +
            '<strong>راننده پیشنهادی: ' +
            escapeHtml(state.autoDispatchSuggestion.driver.name) +
            '</strong><br/>' +
            escapeHtml(state.autoDispatchSuggestion.reason) +
            '</div>'
          : ''

        formHtml =
          '<form class="form-card" id="new-dist-form">' +
          '<div class="panel-head-row"><h3>ایجاد لیست توزیع روزانه جدید</h3>' +
          '<button type="button" class="btn btn--ghost btn--sm" id="btn-cancel-new-dist">بستن</button></div>' +
          '<div class="field"><label class="field-label" for="dist-shop-input">جستجوی مغازه‌دار</label>' +
          '<input id="dist-shop-input" class="field-control" type="text" placeholder="مثلاً سوپرمارکت احمدی" value="' +
          escapeHtml(state.distDraft.shopName) +
          '" />' +
          '<div class="filter-pills" role="listbox" aria-label="فهرست مغازه‌داران">' +
          shopOptionsHtml +
          '</div></div>' +
          '<div class="item-builder-row">' +
          '<div><label class="field-label" for="dist-item-name">نام کالا</label>' +
          '<input id="dist-item-name" class="field-control" type="text" list="barino-products-list" placeholder="مثلاً کارتن روغن سرخ‌کردنی" value="' +
          escapeHtml(state.distDraft.pendingItemName) +
          '" />' +
          '<datalist id="barino-products-list">' +
          productOptions +
          '</datalist></div>' +
          '<div><label class="field-label" for="dist-item-qty">تعداد</label>' +
          '<input id="dist-item-qty" class="field-control" type="text" inputmode="numeric" value="' +
          escapeHtml(state.distDraft.pendingItemQty) +
          '" /></div>' +
          '<button type="button" class="btn btn--soft btn--sm" id="btn-add-draft-item">+ افزودن کالا</button>' +
          '</div>' +
          draftTable +
          '<div class="form-grid">' +
          '<div><label class="field-label" for="dist-driver-select">تخصیص به راننده</label>' +
          '<select id="dist-driver-select" class="field-control">' +
          driverOptions +
          '</select></div>' +
          '<div style="display:flex;align-items:flex-end"><button type="button" class="btn btn--soft btn--sm" id="btn-auto-dispatch-suggest" style="width:100%">پیشنهاد تخصیص خودکار (Auto-Dispatch)</button></div>' +
          '</div>' +
          autoBox +
          '<div class="action-row">' +
          '<button type="submit" class="btn btn--primary btn--sm" id="btn-publish-dist">قفل نرخ و انتشار</button>' +
          '</div></form>'
      }

      var filterDefs = [
        { key: 'ALL', label: 'همه' },
        { key: 'PENDING', label: 'در انتظار تخصیص' },
        { key: 'ASSIGNED', label: 'تخصیص‌یافته' },
        { key: 'EN_ROUTE', label: 'در مسیر' },
        { key: 'DELIVERED', label: 'تحویل‌شده' },
        { key: 'DISCREPANCY', label: 'دارای اختلاف' },
      ]

      var rowsHtml = filtered.length
        ? filtered
            .map(function (d) {
              var selectedCls = d.id === state.selectedDistId ? ' is-selected' : ''
              var stats = computeDiscrepancyStats(d)
              return (
                '<button type="button" class="data-row' +
                selectedCls +
                '" data-select-dist="' +
                escapeHtml(d.id) +
                '">' +
                '<div class="data-row-top"><strong>' +
                escapeHtml(d.shopName) +
                ' · ' +
                escapeHtml(d.code) +
                '</strong>' +
                statusBadgeHtml(d.status) +
                '</div>' +
                '<div class="data-row-meta">' +
                '<span>راننده: ' +
                escapeHtml(d.driverName || 'تخصیص‌نشده') +
                '</span>' +
                '<span>اقلام درخواستی: ' +
                toFaDigits(stats.plannedTotal) +
                '</span>' +
                (stats.hasDiscrepancy
                  ? '<span style="color:var(--danger);font-weight:700">اختلاف: ' + toFaDigits(stats.diffUnits) + ' عدد</span>'
                  : '') +
                '<span>' +
                escapeHtml(d.dateJalali) +
                '</span>' +
                '</div></button>'
              )
            })
            .join('')
        : '<div class="empty-state"><span>لیست توزیعی با این فیلتر پیدا نشد.</span></div>'

      primaryEl.innerHTML =
        '<div class="panel-card">' +
        '<div class="panel-head-row"><div><h2>لیست توزیع روزانه</h2><p class="panel-sub">انتخاب مغازه، کالا، تعداد درخواستی و تخصیص به راننده</p></div>' +
        '<button type="button" class="btn btn--primary btn--sm" id="btn-new-distribution">لیست توزیع جدید</button></div>' +
        formHtml +
        '<div class="toolbar">' +
        '<input type="search" id="owner-dist-search" class="field-control" aria-label="جستجو در بارها و چک‌ها" placeholder="جستجوی مغازه، کالا، راننده یا کد سفارش…" value="' +
        escapeHtml(state.listSearch) +
        '" />' +
        '<div class="filter-pills">' +
        filterDefs
          .map(function (f) {
            return (
              '<button type="button" class="filter-pill' +
              (state.listFilter === f.key ? ' is-active' : '') +
              '" data-dist-filter="' +
              f.key +
              '">' +
              escapeHtml(f.label) +
              '</button>'
            )
          })
          .join('') +
        '</div></div>' +
        '<div class="data-list" data-testid="delivery-list-table">' +
        rowsHtml +
        '</div></div>'

      // Bindings
      var newBtn = $('#btn-new-distribution', primaryEl)
      if (newBtn) {
        newBtn.addEventListener('click', function () {
          state.showNewDistForm = !state.showNewDistForm
          state.autoDispatchSuggestion = null
          renderOwnerDistributions()
        })
      }

      var cancelBtn = $('#btn-cancel-new-dist', primaryEl)
      if (cancelBtn) {
        cancelBtn.addEventListener('click', function () {
          state.showNewDistForm = false
          state.draftItems = []
          state.distDraft = { shopName: '', pendingItemName: '', pendingItemQty: '10', selectedDriverId: '' }
          state.autoDispatchSuggestion = null
          renderOwnerDistributions()
        })
      }

      var shopDraftInp = $('#dist-shop-input', primaryEl)
      if (shopDraftInp) {
        shopDraftInp.addEventListener('input', function () {
          state.distDraft.shopName = shopDraftInp.value
        })
      }
      var itemDraftInp = $('#dist-item-name', primaryEl)
      if (itemDraftInp) {
        itemDraftInp.addEventListener('input', function () {
          state.distDraft.pendingItemName = itemDraftInp.value
        })
      }
      var qtyDraftInp = $('#dist-item-qty', primaryEl)
      if (qtyDraftInp) {
        qtyDraftInp.addEventListener('input', function () {
          state.distDraft.pendingItemQty = qtyDraftInp.value
        })
      }
      var drvDraftSel = $('#dist-driver-select', primaryEl)
      if (drvDraftSel) {
        drvDraftSel.addEventListener('change', function () {
          state.distDraft.selectedDriverId = drvDraftSel.value
        })
      }

      $$('[data-pick-shop]', primaryEl).forEach(function (chip) {
        chip.addEventListener('click', function () {
          var picked = chip.getAttribute('data-pick-shop') || ''
          state.distDraft.shopName = picked
          var shopInput = $('#dist-shop-input', primaryEl)
          if (shopInput) shopInput.value = picked
        })
      })

      var addDraftBtn = $('#btn-add-draft-item', primaryEl)
      if (addDraftBtn) {
        addDraftBtn.addEventListener('click', function () {
          var nameInput = $('#dist-item-name', primaryEl)
          var qtyInput = $('#dist-item-qty', primaryEl)
          var itemName = (nameInput ? nameInput.value : '').trim()
          var qty = Math.max(1, parseInt(toEnDigits(qtyInput ? qtyInput.value : '1'), 10) || 0)
          if (!itemName || qty < 1) {
            showNotice('error', 'اطلاعات کالا ناقص است', 'نام کالا و تعداد معتبر را وارد کنید.')
            return
          }
          var matchedProd = (store.products || []).filter(function (p) {
            return normalizeSearch(p.name) === normalizeSearch(itemName)
          })[0]
          state.draftItems.push({
            name: itemName,
            unit: matchedProd ? matchedProd.unit : 'عدد',
            plannedQty: qty,
            deliveredQty: null,
            unitPrice: matchedProd ? matchedProd.unitPrice : 500000,
          })
          state.distDraft.pendingItemName = ''
          state.distDraft.pendingItemQty = '1'
          renderOwnerDistributions()
        })
      }

      $$('[data-remove-draft-item]', primaryEl).forEach(function (btn) {
        btn.addEventListener('click', function () {
          var idx = Number(btn.getAttribute('data-remove-draft-item'))
          state.draftItems.splice(idx, 1)
          renderOwnerDistributions()
        })
      })

      var autoSuggestBtn = $('#btn-auto-dispatch-suggest', primaryEl)
      if (autoSuggestBtn) {
        autoSuggestBtn.addEventListener('click', function () {
          var shopEl = $('#dist-shop-input', primaryEl)
          var nameEl = $('#dist-item-name', primaryEl)
          var qtyEl = $('#dist-item-qty', primaryEl)
          if (shopEl) state.distDraft.shopName = shopEl.value
          if (nameEl) state.distDraft.pendingItemName = nameEl.value
          if (qtyEl) state.distDraft.pendingItemQty = qtyEl.value

          var suggestion = DispatcherStrategy.suggestDriver(store)
          state.autoDispatchSuggestion = suggestion
          if (suggestion) state.distDraft.selectedDriverId = suggestion.driver.id
          renderOwnerDistributions()
        })
      }

      var newDistForm = $('#new-dist-form', primaryEl)
      if (newDistForm) {
        newDistForm.addEventListener('submit', function (event) {
          event.preventDefault()
          var shopName = ($('#dist-shop-input', newDistForm).value || '').trim()
          var pendingItemName = ($('#dist-item-name', newDistForm).value || '').trim()
          var pendingQty = Math.max(1, parseInt(toEnDigits($('#dist-item-qty', newDistForm).value || '0'), 10) || 0)

          var items = state.draftItems.slice()
          if (pendingItemName && pendingQty > 0) {
            var prodMatch = (store.products || []).filter(function (p) {
              return normalizeSearch(p.name) === normalizeSearch(pendingItemName)
            })[0]
            items.push({
              name: pendingItemName,
              unit: prodMatch ? prodMatch.unit : 'عدد',
              plannedQty: pendingQty,
              deliveredQty: null,
              unitPrice: prodMatch ? prodMatch.unitPrice : 500000,
            })
          }

          if (!shopName || !items.length) {
            showNotice('error', 'تکمیل فرم لازم است', 'لطفاً مغازه‌دار و حداقل یک کالا با تعداد معتبر را وارد کنید.')
            return
          }

          var shopObj = (store.shops || []).filter(function (s) {
            return normalizeSearch(s.name).indexOf(normalizeSearch(shopName)) !== -1
          })[0]
          if (!shopObj) {
            shopObj = {
              id: 'shop_' + Date.now().toString(36),
              name: shopName,
              ownerName: shopName,
              mobile: '09120000000',
              address: 'آدرس ثبت‌شده توسط عمده‌فروش',
            }
            store.shops.push(shopObj)
          }

          var drvId = ($('#dist-driver-select', newDistForm).value || '').trim()
          var drvObj = (store.drivers || []).filter(function (d) {
            return d.id === drvId
          })[0]

          var nextNum = 101 + (store.distributions || []).length
          var newDist = {
            id: 'dist_' + Date.now().toString(36),
            code: 'BRN-1405-' + nextNum,
            dateJalali: '۱۴۰۵/۰۹/۱۱',
            monthKey: '۱۴۰۵/۰۹',
            isToday: true,
            wholesalerName: user.businessName || user.fullName || 'پخش عمده‌فروشی',
            wholesalerMobile: user.mobile,
            shopId: shopObj.id,
            shopName: shopObj.name,
            shopMobile: shopObj.mobile,
            shopAddress: shopObj.address,
            driverId: drvObj ? drvObj.id : '',
            driverName: drvObj ? drvObj.name : 'تخصیص‌نشده',
            driverMobile: drvObj ? drvObj.mobile : '',
            routeOrder: (store.distributions || []).length + 1,
            status: drvObj ? 'ASSIGNED' : 'PENDING',
            dispatchMode: state.autoDispatchSuggestion ? 'AUTO_EXTENSIBLE' : 'MANUAL',
            rateLocked: true,
            deliveryFee: 1200000,
            items: items,
            discrepancyReason: '',
            discrepancyNote: '',
            timeline: [
              {
                label:
                  'ثبت و قفل نرخ لیست توزیع' +
                  (drvObj ? ' · تخصیص به ' + drvObj.name : ' · در انتظار تخصیص راننده'),
                at: currentTimeLabel(),
              },
            ],
            proof: null,
          }

          store.distributions.unshift(newDist)
          saveWorkspace(store)
          state.showNewDistForm = false
          state.draftItems = []
          state.distDraft = { shopName: '', pendingItemName: '', pendingItemQty: '10', selectedDriverId: '' }
          state.autoDispatchSuggestion = null
          state.selectedDistId = newDist.id
          showNotice(
            'success',
            'لیست توزیع منتشر شد',
            'سفارش ' + newDist.code + ' برای «' + newDist.shopName + '» با موفقیت ثبت و منتشر شد.'
          )
          renderAll()
        })
      }

      var searchEl = $('#owner-dist-search', primaryEl)
      if (searchEl) {
        searchEl.addEventListener('input', function () {
          state.listSearch = searchEl.value
          renderOwnerDistributions()
          var fresh = $('#owner-dist-search', primaryEl)
          if (fresh) {
            fresh.focus()
            fresh.setSelectionRange(fresh.value.length, fresh.value.length)
          }
        })
      }

      $$('[data-dist-filter]', primaryEl).forEach(function (pill) {
        pill.addEventListener('click', function () {
          state.listFilter = pill.getAttribute('data-dist-filter')
          renderOwnerDistributions()
        })
      })

      $$('[data-select-dist]', primaryEl).forEach(function (row) {
        row.addEventListener('click', function () {
          selectDistribution(row.getAttribute('data-select-dist'))
        })
      })

      renderDistributionDetailForOwner()
    }

    function renderDistributionDetailForOwner() {
      var dist = (store.distributions || []).filter(function (d) {
        return d.id === state.selectedDistId
      })[0]
      if (!dist) {
        detailEl.innerHTML =
          '<div class="panel-card"><div class="empty-state"><span>یک لیست توزیع را انتخاب کنید تا جزئیات کامل آن نمایش داده شود.</span></div></div>'
        return
      }

      var stats = computeDiscrepancyStats(dist)
      var itemsRows = (dist.items || [])
        .map(function (it) {
          var delivered = it.deliveredQty == null ? '—' : toFaDigits(it.deliveredQty)
          var diff =
            it.deliveredQty == null
              ? '—'
              : it.deliveredQty - it.plannedQty === 0
                ? 'بدون اختلاف'
                : toFaDigits(it.deliveredQty - it.plannedQty)
          return (
            '<tr><td>' +
            escapeHtml(it.name) +
            '</td><td>' +
            toFaDigits(it.plannedQty) +
            '</td><td>' +
            delivered +
            '</td><td>' +
            diff +
            '</td></tr>'
          )
        })
        .join('')

      var canReassign =
        dist.status !== 'DELIVERED' && dist.status !== 'DELIVERED_WITH_DISCREPANCY' && dist.status !== 'FAILED'
      var assignBlock = canReassign
        ? '<div class="detail-section"><h4>تخصیص راننده</h4>' +
          '<div class="action-row">' +
          '<select id="detail-assign-driver" class="field-control" style="max-width:220px">' +
          '<option value="">انتخاب راننده…</option>' +
          (store.drivers || [])
            .map(function (drv) {
              return (
                '<option value="' +
                escapeHtml(drv.id) +
                '"' +
                (drv.id === dist.driverId ? ' selected' : '') +
                '>' +
                escapeHtml(drv.name) +
                '</option>'
              )
            })
            .join('') +
          '</select>' +
          '<button type="button" class="btn btn--primary btn--sm" id="btn-apply-driver-assign">ثبت تخصیص</button>' +
          '<button type="button" class="btn btn--soft btn--sm" id="btn-auto-assign-detail">تخصیص خودکار</button>' +
          '</div></div>'
        : ''

      var proofBlock = dist.proof
        ? '<div class="detail-section"><h4>مدرک تحویل، امضای دستی و عکس بار/رسید</h4>' +
          '<p class="panel-sub">تحویل‌گیرنده: <strong>' +
          escapeHtml(dist.proof.signerName) +
          '</strong> · زمان: ' +
          escapeHtml(dist.proof.deliveredAt) +
          '</p>' +
          (dist.discrepancyReason
            ? '<div class="discrepancy-box"><strong>علت اختلاف: ' +
              escapeHtml(dist.discrepancyReason) +
              '</strong><span>' +
              escapeHtml(dist.discrepancyNote || '') +
              '</span></div>'
            : '') +
          '<img class="signature-preview-img" src="' +
          escapeHtml(dist.proof.signatureDataUrl) +
          '" alt="امضای دستی مغازه‌دار" />' +
          '<div class="photo-grid">' +
          (dist.proof.cargoPhotoUrl
            ? '<div class="photo-slot"><strong>عکس بار</strong><img class="photo-thumb" src="' +
              escapeHtml(dist.proof.cargoPhotoUrl) +
              '" alt="عکس بار تحویلی" /></div>'
            : '') +
          (dist.proof.receiptPhotoUrl
            ? '<div class="photo-slot"><strong>عکس رسید</strong><img class="photo-thumb" src="' +
              escapeHtml(dist.proof.receiptPhotoUrl) +
              '" alt="عکس رسید تحویل" /></div>'
            : '') +
          '</div>' +
          '<p class="panel-sub">مهر شواهد: <code>' +
          escapeHtml(dist.proof.sealHash) +
          '</code></p>' +
          '<button type="button" class="btn btn--soft btn--sm" id="btn-owner-download-receipt">دانلود رسید تحویل</button>' +
          '</div>'
        : ''

      detailEl.innerHTML =
        '<div class="panel-card">' +
        '<div class="panel-head-row"><div><h3>' +
        escapeHtml(dist.shopName) +
        '</h3><p class="panel-sub">' +
        escapeHtml(dist.code + ' · ' + dist.shopAddress) +
        '</p></div>' +
        statusBadgeHtml(dist.status) +
        '</div>' +
        '<div class="data-row-meta">' +
        '<span>راننده: <strong>' +
        escapeHtml(dist.driverName || 'تخصیص‌نشده') +
        '</strong></span>' +
        '<span>مجموع درخواستی: ' +
        toFaDigits(stats.plannedTotal) +
        '</span>' +
        '<span>مجموع تحویلی: ' +
        (dist.proof ? toFaDigits(stats.deliveredTotal) : 'در انتظار تحویل') +
        '</span>' +
        '</div>' +
        '<div class="detail-section"><h4>اقلام کالا و مقایسه مقدار درخواستی با تحویلی</h4>' +
        '<table class="item-table"><thead><tr><th>کالا</th><th>درخواستی</th><th>تحویلی واقعی</th><th>اختلاف</th></tr></thead><tbody>' +
        itemsRows +
        '</tbody></table></div>' +
        assignBlock +
        proofBlock +
        '<div class="detail-section"><h4>تاریخچه وضعیت</h4><ul class="timeline">' +
        (dist.timeline || [])
          .map(function (ev) {
            return '<li><span>' + escapeHtml(ev.label) + '</span><span>' + escapeHtml(ev.at) + '</span></li>'
          })
          .join('') +
        '</ul></div></div>'

      var assignBtn = $('#btn-apply-driver-assign', detailEl)
      if (assignBtn) {
        assignBtn.addEventListener('click', function () {
          var sel = $('#detail-assign-driver', detailEl)
          var drvId = sel ? sel.value : ''
          var drv = (store.drivers || []).filter(function (d) {
            return d.id === drvId
          })[0]
          if (!drv) {
            showNotice('error', 'راننده انتخاب نشده است', 'ابتدا یک راننده را انتخاب کنید.')
            return
          }
          dist.driverId = drv.id
          dist.driverName = drv.name
          dist.driverMobile = drv.mobile
          dist.status = 'ASSIGNED'
          dist.timeline.push({ label: 'تخصیص دستی به راننده ' + drv.name, at: currentTimeLabel() })
          saveWorkspace(store)
          showNotice('success', 'تخصیص انجام شد', 'لیست ' + dist.code + ' به «' + drv.name + '» تخصیص داده شد.')
          renderAll()
        })
      }

      var autoBtn = $('#btn-auto-assign-detail', detailEl)
      if (autoBtn) {
        autoBtn.addEventListener('click', function () {
          var suggestion = DispatcherStrategy.suggestDriver(store)
          if (!suggestion) return
          dist.driverId = suggestion.driver.id
          dist.driverName = suggestion.driver.name
          dist.driverMobile = suggestion.driver.mobile
          dist.status = 'ASSIGNED'
          dist.dispatchMode = 'AUTO_EXTENSIBLE'
          dist.timeline.push({
            label: 'تخصیص خودکار به ' + suggestion.driver.name + ' (' + suggestion.reason + ')',
            at: currentTimeLabel(),
          })
          saveWorkspace(store)
          showNotice('success', 'تخصیص خودکار انجام شد', suggestion.driver.name + ' انتخاب و تخصیص یافت.')
          renderAll()
        })
      }

      var dlBtn = $('#btn-owner-download-receipt', detailEl)
      if (dlBtn) {
        dlBtn.addEventListener('click', function () {
          downloadReceiptFile(dist)
          showNotice('success', 'رسید آماده شد', 'فایل رسید تحویل ' + dist.code + ' دانلود شد.')
        })
      }
    }

    /* ------------------------------------------- OWNER: Drivers & Dispatch */

    function renderOwnerDrivers() {
      layoutEl.classList.remove('is-full')
      detailEl.hidden = false

      var q = normalizeSearch(state.driverSearch)
      var drivers = (store.drivers || []).filter(function (drv) {
        if (!q) return true
        return normalizeSearch([drv.name, drv.mobile, drv.vehicle, drv.plate].join(' ')).indexOf(q) !== -1
      })

      if (!drivers.some(function (d) { return d.id === state.selectedDriverId }) && drivers.length) {
        state.selectedDriverId = drivers[0].id
      }

      primaryEl.innerHTML =
        '<div class="panel-card">' +
        '<div class="panel-head-row"><div><h2>مدیریت رانندگان و تخصیص درخواست‌ها</h2><p class="panel-sub">مشاهده ناوگان، ظرفیت، سفارش‌های فعال و تخصیص دستی یا خودکار</p></div></div>' +
        '<input type="search" id="owner-driver-search" class="field-control" aria-label="جستجوی راننده یا پلاک" placeholder="جستجو بر اساس نام راننده، موبایل یا پلاک…" value="' +
        escapeHtml(state.driverSearch) +
        '" />' +
        '<div class="data-list">' +
        (drivers.length
          ? drivers
              .map(function (drv) {
                var assignedStops = (store.distributions || []).filter(function (d) {
                  return d.driverId === drv.id
                })
                var selectedCls = drv.id === state.selectedDriverId ? ' is-selected' : ''
                return (
                  '<button type="button" class="data-row' +
                  selectedCls +
                  '" data-select-driver="' +
                  escapeHtml(drv.id) +
                  '">' +
                  '<div class="data-row-top"><strong>' +
                  escapeHtml(drv.name) +
                  '</strong><span class="status-badge status-badge--delivered">آماده به کار</span></div>' +
                  '<div class="data-row-meta"><span>' +
                  escapeHtml(drv.vehicle + ' · ' + drv.plate) +
                  '</span><span>تعداد سفارش‌ها: ' +
                  toFaDigits(assignedStops.length) +
                  '</span></div></button>'
                )
              })
              .join('')
          : '<div class="empty-state"><span>راننده‌ای با این جستجو پیدا نشد.</span></div>') +
        '</div></div>'

      var searchEl = $('#owner-driver-search', primaryEl)
      if (searchEl) {
        searchEl.addEventListener('input', function () {
          state.driverSearch = searchEl.value
          renderOwnerDrivers()
          var fresh = $('#owner-driver-search', primaryEl)
          if (fresh) {
            fresh.focus()
            fresh.setSelectionRange(fresh.value.length, fresh.value.length)
          }
        })
      }

      $$('[data-select-driver]', primaryEl).forEach(function (btn) {
        btn.addEventListener('click', function () {
          state.selectedDriverId = btn.getAttribute('data-select-driver')
          renderOwnerDrivers()
        })
      })

      var drv = (store.drivers || []).filter(function (d) {
        return d.id === state.selectedDriverId
      })[0]
      if (!drv) {
        detailEl.innerHTML = '<div class="panel-card"><div class="empty-state"><span>یک راننده را انتخاب کنید.</span></div></div>'
        return
      }

      var driverStops = (store.distributions || []).filter(function (d) {
        return d.driverId === drv.id
      })
      var unassigned = (store.distributions || []).filter(function (d) {
        return !d.driverId || d.status === 'PENDING'
      })

      detailEl.innerHTML =
        '<div class="panel-card">' +
        '<div class="panel-head-row"><div><h3>' +
        escapeHtml(drv.name) +
        '</h3><p class="panel-sub">' +
        escapeHtml(drv.vehicle + ' · پلاک ' + drv.plate + ' · ظرفیت ' + drv.capacityLabel) +
        '</p></div></div>' +
        '<div class="detail-section"><h4>سفارش‌های فعلی راننده (' +
        toFaDigits(driverStops.length) +
        ')</h4>' +
        (driverStops.length
          ? driverStops
              .map(function (st) {
                return (
                  '<button type="button" class="data-row" data-jump-dist="' +
                  escapeHtml(st.id) +
                  '"><div class="data-row-top"><strong>' +
                  escapeHtml(st.code + ' · ' + st.shopName) +
                  '</strong>' +
                  statusBadgeHtml(st.status) +
                  '</div></button>'
                )
              })
              .join('')
          : '<p class="panel-sub">هنوز سفارشی به این راننده تخصیص داده نشده است.</p>') +
        '</div>' +
        '<div class="detail-section"><h4>تخصیص درخواست‌های منتظر به ' +
        escapeHtml(drv.name) +
        '</h4>' +
        (unassigned.length
          ? unassigned
              .map(function (st) {
                return (
                  '<div class="action-row" style="justify-content:space-between;align-items:center">' +
                  '<span>' +
                  escapeHtml(st.code + ' — ' + st.shopName) +
                  '</span>' +
                  '<button type="button" class="btn btn--primary btn--sm" data-assign-to-current="' +
                  escapeHtml(st.id) +
                  '">تخصیص به راننده</button></div>'
                )
              })
              .join('')
          : '<p class="panel-sub">درخواست بدون راننده‌ای باقی نمانده است.</p>') +
        '</div></div>'

      $$('[data-jump-dist]', detailEl).forEach(function (btn) {
        btn.addEventListener('click', function () {
          selectDistribution(btn.getAttribute('data-jump-dist'), 'owner-distributions')
        })
      })

      $$('[data-assign-to-current]', detailEl).forEach(function (btn) {
        btn.addEventListener('click', function () {
          var distId = btn.getAttribute('data-assign-to-current')
          var target = (store.distributions || []).filter(function (d) {
            return d.id === distId
          })[0]
          if (!target) return
          target.driverId = drv.id
          target.driverName = drv.name
          target.driverMobile = drv.mobile
          target.status = 'ASSIGNED'
          target.timeline.push({ label: 'تخصیص به راننده ' + drv.name, at: currentTimeLabel() })
          saveWorkspace(store)
          showNotice('success', 'تخصیص انجام شد', target.code + ' به «' + drv.name + '» واگذار شد.')
          renderOwnerDrivers()
        })
      })
    }

    /* -------------------------------------------------- OWNER: Cheques & Due */

    function renderOwnerCheques() {
      layoutEl.classList.remove('is-full')
      detailEl.hidden = false

      var q = normalizeSearch(state.chequeSearch)
      var cheques = (store.cheques || []).filter(function (c) {
        if (state.chequeFilter === 'DUE_SOON' && !(c.daysUntilDue >= 0 && c.daysUntilDue <= 5 && c.status !== 'CLEARED')) {
          return false
        }
        if (state.chequeFilter !== 'ALL' && state.chequeFilter !== 'DUE_SOON' && c.status !== state.chequeFilter) {
          return false
        }
        if (!q) return true
        return normalizeSearch([c.serial, c.bank, c.shopName, c.amount, c.dueDate].join(' ')).indexOf(q) !== -1
      })

      if (!cheques.some(function (c) { return c.id === state.selectedChequeId }) && cheques.length) {
        state.selectedChequeId = cheques[0].id
      }

      var newChequeFormHtml = state.showNewChequeForm
        ? '<form class="form-card" id="new-cheque-form">' +
          '<div class="panel-head-row"><h3>ثبت چک جدید</h3><button type="button" class="btn btn--ghost btn--sm" id="btn-cancel-cheque">بستن</button></div>' +
          '<div class="form-grid">' +
          '<div><label class="field-label" for="chq-shop">مغازه‌دار</label><select id="chq-shop" class="field-control">' +
          (store.shops || [])
            .map(function (s) {
              return '<option value="' + escapeHtml(s.id) + '">' + escapeHtml(s.name) + '</option>'
            })
            .join('') +
          '</select></div>' +
          '<div><label class="field-label" for="chq-bank">بانک</label><input id="chq-bank" class="field-control" type="text" value="بانک ملت" /></div>' +
          '<div><label class="field-label" for="chq-amount">مبلغ به ریال</label><input id="chq-amount" class="field-control" type="text" inputmode="numeric" placeholder="150000000" /></div>' +
          '<div><label class="field-label" for="chq-serial">سریال چک</label><input id="chq-serial" class="field-control" type="text" inputmode="numeric" placeholder="98123456" /></div>' +
          '<div><label class="field-label" for="chq-due">تاریخ سررسید شمسی</label><input id="chq-due" class="field-control" type="text" value="۱۴۰۵/۰۹/۱۸" /></div>' +
          '</div><div class="action-row"><button type="submit" class="btn btn--primary btn--sm" id="btn-save-cheque">ذخیره چک</button></div></form>'
        : ''

      var filterDefs = [
        { key: 'ALL', label: 'همه' },
        { key: 'DUE_SOON', label: 'نزدیک سررسید' },
        { key: 'IN_COLLECTION', label: 'در جریان وصول' },
        { key: 'CLEARED', label: 'پاس‌شده' },
        { key: 'BOUNCED', label: 'برگشت‌خورده' },
      ]

      primaryEl.innerHTML =
        '<div class="panel-card">' +
        '<div class="panel-head-row"><div><h2>چک‌ها و سررسید</h2><p class="panel-sub">مدیریت چک مشتریان، یادآوری پرداخت و ثبت نتیجه پاس یا برگشت</p></div>' +
        '<button type="button" class="btn btn--primary btn--sm" id="btn-new-cheque">ثبت چک جدید</button></div>' +
        newChequeFormHtml +
        '<div class="toolbar">' +
        '<input type="search" id="owner-cheque-search" class="field-control" aria-label="جستجو در چک‌ها" placeholder="جستجوی سریال چک، نام مغازه یا بانک…" value="' +
        escapeHtml(state.chequeSearch) +
        '" />' +
        '<div class="filter-pills">' +
        filterDefs
          .map(function (f) {
            return (
              '<button type="button" class="filter-pill' +
              (state.chequeFilter === f.key ? ' is-active' : '') +
              '" data-chq-filter="' +
              f.key +
              '">' +
              escapeHtml(f.label) +
              '</button>'
            )
          })
          .join('') +
        '</div></div>' +
        '<div class="data-list">' +
        (cheques.length
          ? cheques
              .map(function (c) {
                var selectedCls = c.id === state.selectedChequeId ? ' is-selected' : ''
                return (
                  '<button type="button" class="data-row' +
                  selectedCls +
                  '" data-select-cheque="' +
                  escapeHtml(c.id) +
                  '">' +
                  '<div class="data-row-top"><strong>سریال ' +
                  toFaDigits(c.serial) +
                  ' · ' +
                  escapeHtml(c.shopName) +
                  '</strong>' +
                  statusBadgeHtml(c.status, CHEQUE_STATUS_META) +
                  '</div>' +
                  '<div class="data-row-meta"><span>' +
                  escapeHtml(c.bank) +
                  '</span><span>' +
                  formatMoneyIRR(c.amount) +
                  '</span><span>سررسید: ' +
                  escapeHtml(c.dueDate) +
                  '</span></div></button>'
                )
              })
              .join('')
          : '<div class="empty-state"><span>چکی با این جستجو یا فیلتر پیدا نشد.</span></div>') +
        '</div></div>'

      var newBtn = $('#btn-new-cheque', primaryEl)
      if (newBtn) {
        newBtn.addEventListener('click', function () {
          state.showNewChequeForm = !state.showNewChequeForm
          renderOwnerCheques()
        })
      }

      var cancelBtn = $('#btn-cancel-cheque', primaryEl)
      if (cancelBtn) {
        cancelBtn.addEventListener('click', function () {
          state.showNewChequeForm = false
          renderOwnerCheques()
        })
      }

      var chqForm = $('#new-cheque-form', primaryEl)
      if (chqForm) {
        chqForm.addEventListener('submit', function (event) {
          event.preventDefault()
          var shopId = $('#chq-shop', chqForm).value
          var shop = (store.shops || []).filter(function (s) {
            return s.id === shopId
          })[0]
          var bank = ($('#chq-bank', chqForm).value || '').trim() || 'بانک ملت'
          var amount = parseInt(toEnDigits($('#chq-amount', chqForm).value).replace(/\D/g, ''), 10) || 0
          var serial = toEnDigits($('#chq-serial', chqForm).value).trim()
          var dueDate = ($('#chq-due', chqForm).value || '').trim() || '۱۴۰۵/۰۹/۱۸'

          if (!serial || amount <= 0) {
            showNotice('error', 'اطلاعات چک ناقص است', 'سریال چک و مبلغ معتبر به ریال را وارد کنید.')
            return
          }

          var created = {
            id: 'chq_' + Date.now().toString(36),
            serial: serial,
            bank: bank,
            amount: amount,
            issueDate: '۱۴۰۵/۰۹/۱۱',
            dueDate: dueDate,
            daysUntilDue: 4,
            shopId: shop ? shop.id : '',
            shopName: shop ? shop.name : 'مغازه‌دار',
            shopMobile: shop ? shop.mobile : '',
            wholesalerName: user.businessName || user.fullName || 'پخش محمدی',
            status: 'REGISTERED',
            bouncedReason: '',
            shopkeeperConfirmed: false,
            reminders: [],
            events: [{ label: 'ثبت چک جدید (' + formatMoneyIRR(amount) + ')', at: currentTimeLabel() }],
          }
          store.cheques.unshift(created)
          saveWorkspace(store)
          state.showNewChequeForm = false
          state.selectedChequeId = created.id
          showNotice('success', 'چک جدید ثبت شد', 'چک با سریال ' + toFaDigits(serial) + ' در سیستم ثبت شد.')
          renderAll()
        })
      }

      var searchEl = $('#owner-cheque-search', primaryEl)
      if (searchEl) {
        searchEl.addEventListener('input', function () {
          state.chequeSearch = searchEl.value
          renderOwnerCheques()
          var fresh = $('#owner-cheque-search', primaryEl)
          if (fresh) {
            fresh.focus()
            fresh.setSelectionRange(fresh.value.length, fresh.value.length)
          }
        })
      }

      $$('[data-chq-filter]', primaryEl).forEach(function (pill) {
        pill.addEventListener('click', function () {
          state.chequeFilter = pill.getAttribute('data-chq-filter')
          renderOwnerCheques()
        })
      })

      $$('[data-select-cheque]', primaryEl).forEach(function (btn) {
        btn.addEventListener('click', function () {
          state.selectedChequeId = btn.getAttribute('data-select-cheque')
          renderOwnerCheques()
        })
      })

      renderOwnerChequeDetail()
    }

    function renderOwnerChequeDetail() {
      var chq = (store.cheques || []).filter(function (c) {
        return c.id === state.selectedChequeId
      })[0]
      if (!chq) {
        detailEl.innerHTML = '<div class="panel-card"><div class="empty-state"><span>یک چک را انتخاب کنید.</span></div></div>'
        return
      }

      var canTransition = chq.status !== 'CLEARED'
      detailEl.innerHTML =
        '<div class="panel-card">' +
        '<div class="panel-head-row"><div><h3>چک سریال ' +
        toFaDigits(chq.serial) +
        '</h3><p class="panel-sub">' +
        escapeHtml(chq.shopName + ' · ' + chq.bank) +
        '</p></div>' +
        statusBadgeHtml(chq.status, CHEQUE_STATUS_META) +
        '</div>' +
        '<div class="kpi-strip">' +
        '<div class="kpi-box"><span>مبلغ چک</span><strong>' +
        formatMoneyIRR(chq.amount) +
        '</strong></div>' +
        '<div class="kpi-box"><span>تاریخ سررسید</span><strong>' +
        escapeHtml(chq.dueDate) +
        '</strong></div></div>' +
        (chq.bouncedReason
          ? '<div class="discrepancy-box"><strong>علت برگشت‌خوردن:</strong><span>' +
            escapeHtml(chq.bouncedReason) +
            '</span></div>'
          : '') +
        '<div class="detail-section"><h4>یادآوری پرداخت و تغییر وضعیت چک</h4>' +
        '<div class="action-row">' +
        '<button type="button" class="btn btn--soft btn--sm" id="btn-send-cheque-reminder">ارسال یادآور پرداخت</button>' +
        (chq.status === 'REGISTERED'
          ? '<button type="button" class="btn btn--soft btn--sm" id="btn-cheque-collection">ثبت در جریان وصول</button>'
          : '') +
        (canTransition
          ? '<button type="button" class="btn btn--primary btn--sm" id="btn-cheque-clear">ثبت پاس‌شدن</button>' +
            '<button type="button" class="btn btn--danger btn--sm" id="btn-cheque-bounce">ثبت برگشت‌خوردن</button>'
          : '') +
        '</div>' +
        (canTransition
          ? '<input id="chq-bounce-reason" class="field-control" type="text" placeholder="در صورت برگشت چک، علت برگشت را بنویسید (مثلاً کسری موجودی)" />'
          : '') +
        '</div>' +
        '<div class="detail-section"><h4>یادآورهای ارسال‌شده (' +
        toFaDigits((chq.reminders || []).length) +
        ')</h4>' +
        ((chq.reminders || []).length
          ? '<ul class="timeline">' +
            chq.reminders
              .map(function (r) {
                return '<li><span>' + escapeHtml(r) + '</span></li>'
              })
              .join('') +
            '</ul>'
          : '<p class="panel-sub">هنوز یادآوری ارسال نشده است.</p>') +
        '</div>' +
        '<div class="detail-section"><h4>تاریخچه چرخه چک</h4><ul class="timeline">' +
        (chq.events || [])
          .map(function (ev) {
            return '<li><span>' + escapeHtml(ev.label) + '</span><span>' + escapeHtml(ev.at) + '</span></li>'
          })
          .join('') +
        '</ul></div></div>'

      var remindBtn = $('#btn-send-cheque-reminder', detailEl)
      if (remindBtn) {
        remindBtn.addEventListener('click', function () {
          var stamp = currentTimeLabel()
          var note = stamp + ' · یادآوری پرداخت سررسید ' + chq.dueDate + ' به ' + chq.shopName
          chq.reminders = chq.reminders || []
          chq.reminders.unshift(note)
          chq.events.push({ label: 'ارسال یادآوری پرداخت چک به مغازه‌دار', at: stamp })
          saveWorkspace(store)
          showNotice('success', 'یادآور ارسال شد', 'پیام یادآوری سررسید چک برای «' + chq.shopName + '» ثبت و ارسال شد.')
          renderOwnerChequeDetail()
        })
      }

      var collBtn = $('#btn-cheque-collection', detailEl)
      if (collBtn) {
        collBtn.addEventListener('click', function () {
          chq.status = 'IN_COLLECTION'
          chq.events.push({ label: 'ارسال به بانک (در جریان وصول)', at: currentTimeLabel() })
          saveWorkspace(store)
          showNotice('success', 'وضعیت چک به‌روزرسانی شد', 'چک در وضعیت «در جریان وصول» قرار گرفت.')
          renderOwnerCheques()
        })
      }

      var clearBtn = $('#btn-cheque-clear', detailEl)
      if (clearBtn) {
        clearBtn.addEventListener('click', function () {
          chq.status = 'CLEARED'
          chq.bouncedReason = ''
          chq.events.push({ label: 'ثبت پاس‌شدن چک (CLEARED)', at: currentTimeLabel() })
          saveWorkspace(store)
          showNotice('success', 'چک پاس شد', 'چک سریال ' + toFaDigits(chq.serial) + ' با موفقیت پاس‌شدن ثبت گردید.')
          renderOwnerCheques()
        })
      }

      var bounceBtn = $('#btn-cheque-bounce', detailEl)
      if (bounceBtn) {
        bounceBtn.addEventListener('click', function () {
          var reasonInput = $('#chq-bounce-reason', detailEl)
          var reason = (reasonInput ? reasonInput.value : '').trim()
          if (!reason) {
            showNotice('error', 'علت برگشت الزامی است', 'پیش از ثبت برگشت چک، علت را در کادر مربوط وارد کنید.')
            if (reasonInput) reasonInput.focus()
            return
          }
          chq.status = 'BOUNCED'
          chq.bouncedReason = reason
          chq.events.push({ label: 'ثبت برگشت‌خوردن چک (BOUNCED): ' + reason, at: currentTimeLabel() })
          saveWorkspace(store)
          showNotice('error', 'برگشت چک ثبت شد', 'چک سریال ' + toFaDigits(chq.serial) + ' به‌عنوان برگشت‌خورده ثبت شد.')
          renderOwnerCheques()
        })
      }
    }

    /* ------------------------------------------- DRIVER: Route & Delivery POD */

    function renderDriverWorkspace() {
      layoutEl.classList.remove('is-full')
      detailEl.hidden = false

      var dists = visibleDistributionsForUser(store, user)
      var q = normalizeSearch(state.listSearch)
      var filtered = dists.filter(function (d) {
        var isDone = d.status === 'DELIVERED' || d.status === 'DELIVERED_WITH_DISCREPANCY'
        if (state.listFilter === 'OPEN' && isDone) return false
        if (state.listFilter === 'DONE' && !isDone) return false
        if (!q) return true
        return (
          normalizeSearch(
            [
              d.code,
              d.shopName,
              d.shopAddress,
              (d.items || [])
                .map(function (it) {
                  return it.name
                })
                .join(' '),
            ].join(' ')
          ).indexOf(q) !== -1
        )
      })

      if (
        (!state.selectedDistId ||
          !dists.some(function (d) {
            return d.id === state.selectedDistId
          })) &&
        filtered.length
      ) {
        state.selectedDistId = filtered[0].id
        resetDeliveryDraftForStop(filtered[0])
      }

      var selectedStop = dists.filter(function (d) {
        return d.id === state.selectedDistId
      })[0]
      if (selectedStop && (!state.deliveryDraft || state.deliveryDraft.stopId !== selectedStop.id)) {
        resetDeliveryDraftForStop(selectedStop)
      }

      primaryEl.innerHTML =
        '<div class="panel-card">' +
        '<div class="panel-head-row"><div><h2>' +
        (state.activeTab === 'driver-delivery' ? 'ثبت تحویل و امضای مغازه‌دار' : 'مسیر و سفارش‌های امروز') +
        '</h2><p class="panel-sub">یک ایستگاه را انتخاب کنید تا جزئیات اقلام، ثبت مقدار واقعی، عکس و امضای دستی باز شود</p></div></div>' +
        '<div class="toolbar">' +
        '<input type="search" id="driver-stop-search" class="field-control" aria-label="جستجوی بار یا مغازه" placeholder="جستجو بر اساس نام مغازه، آدرس یا کالا…" value="' +
        escapeHtml(state.listSearch) +
        '" />' +
        '<div class="filter-pills">' +
        '<button type="button" class="filter-pill' +
        (state.listFilter === 'ALL' ? ' is-active' : '') +
        '" data-drv-filter="ALL">همه</button>' +
        '<button type="button" class="filter-pill' +
        (state.listFilter === 'OPEN' ? ' is-active' : '') +
        '" data-drv-filter="OPEN">در انتظار / در مسیر</button>' +
        '<button type="button" class="filter-pill' +
        (state.listFilter === 'DONE' ? ' is-active' : '') +
        '" data-drv-filter="DONE">تحویل‌شده</button>' +
        '</div></div>' +
        '<div class="data-list">' +
        (filtered.length
          ? filtered
              .map(function (d) {
                var selectedCls = d.id === state.selectedDistId ? ' is-selected' : ''
                return (
                  '<button type="button" class="data-row' +
                  selectedCls +
                  '" data-testid="driver-stop-card" data-select-stop="' +
                  escapeHtml(d.id) +
                  '">' +
                  '<div class="data-row-top"><strong>ایستگاه ' +
                  toFaDigits(d.routeOrder || 1) +
                  ' · ' +
                  escapeHtml(d.shopName) +
                  '</strong>' +
                  statusBadgeHtml(d.status) +
                  '</div>' +
                  '<div class="data-row-meta"><span>' +
                  escapeHtml(d.code) +
                  '</span><span>' +
                  escapeHtml(d.shopAddress) +
                  '</span></div></button>'
                )
              })
              .join('')
          : '<div class="empty-state"><span>سفارشی با این جستجو پیدا نشد.</span></div>') +
        '</div></div>'

      var searchEl = $('#driver-stop-search', primaryEl)
      if (searchEl) {
        searchEl.addEventListener('input', function () {
          state.listSearch = searchEl.value
          renderDriverWorkspace()
          var fresh = $('#driver-stop-search', primaryEl)
          if (fresh) {
            fresh.focus()
            fresh.setSelectionRange(fresh.value.length, fresh.value.length)
          }
        })
      }

      $$('[data-drv-filter]', primaryEl).forEach(function (pill) {
        pill.addEventListener('click', function () {
          state.listFilter = pill.getAttribute('data-drv-filter')
          renderDriverWorkspace()
        })
      })

      $$('[data-select-stop]', primaryEl).forEach(function (card) {
        card.addEventListener('click', function () {
          selectDistribution(card.getAttribute('data-select-stop'))
        })
      })

      renderDriverStopDetail(selectedStop)
    }

    function setupSignatureCanvas(draft) {
      var canvas = $('#signature-canvas', detailEl)
      if (!canvas) return
      var ctx = canvas.getContext('2d')
      var dpr = window.devicePixelRatio || 1
      var rect = canvas.getBoundingClientRect()
      var cssW = Math.max(260, rect.width || 300)
      var cssH = 170
      canvas.width = Math.round(cssW * dpr)
      canvas.height = Math.round(cssH * dpr)
      ctx.scale(dpr, dpr)
      ctx.lineWidth = 2.6
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.strokeStyle = '#073f3a'

      function redrawStrokes() {
        ctx.clearRect(0, 0, cssW, cssH)
        ;(draft.strokes || []).forEach(function (stroke) {
          if (!stroke.length) return
          ctx.beginPath()
          ctx.moveTo(stroke[0].x, stroke[0].y)
          for (var i = 1; i < stroke.length; i += 1) {
            ctx.lineTo(stroke[i].x, stroke[i].y)
          }
          ctx.stroke()
        })
        if (draft.strokes && draft.strokes.length) {
          draft.signatureDataUrl = canvas.toDataURL('image/png')
        } else {
          draft.signatureDataUrl = ''
        }
      }

      redrawStrokes()

      var drawing = false
      var currentStroke = []

      function pointFromEvent(evt) {
        var box = canvas.getBoundingClientRect()
        var clientX = evt.clientX != null ? evt.clientX : (evt.touches && evt.touches[0] ? evt.touches[0].clientX : 0)
        var clientY = evt.clientY != null ? evt.clientY : (evt.touches && evt.touches[0] ? evt.touches[0].clientY : 0)
        return {
          x: Math.max(0, Math.min(cssW, clientX - box.left)),
          y: Math.max(0, Math.min(cssH, clientY - box.top)),
        }
      }

      function startDraw(evt) {
        evt.preventDefault()
        drawing = true
        if (evt.pointerId != null && canvas.setPointerCapture) {
          try {
            canvas.setPointerCapture(evt.pointerId)
          } catch (e) {
            /* ignore */
          }
        }
        var pt = pointFromEvent(evt)
        currentStroke = [pt]
        ctx.beginPath()
        ctx.moveTo(pt.x, pt.y)
      }

      function moveDraw(evt) {
        if (!drawing) return
        evt.preventDefault()
        var pt = pointFromEvent(evt)
        currentStroke.push(pt)
        ctx.lineTo(pt.x, pt.y)
        ctx.stroke()
      }

      function endDraw() {
        if (!drawing) return
        drawing = false
        if (currentStroke.length === 1) {
          currentStroke.push({ x: currentStroke[0].x + 1, y: currentStroke[0].y + 1 })
        }
        draft.strokes = draft.strokes || []
        draft.strokes.push(currentStroke)
        draft.signatureDataUrl = canvas.toDataURL('image/png')
        currentStroke = []
      }

      if (window.PointerEvent) {
        canvas.addEventListener('pointerdown', startDraw)
        canvas.addEventListener('pointermove', moveDraw)
        canvas.addEventListener('pointerup', endDraw)
        canvas.addEventListener('pointercancel', endDraw)
        window.addEventListener('pointerup', endDraw)
      } else {
        canvas.addEventListener('mousedown', startDraw)
        canvas.addEventListener('mousemove', moveDraw)
        window.addEventListener('mouseup', endDraw)
        canvas.addEventListener('touchstart', startDraw, { passive: false })
        canvas.addEventListener('touchmove', moveDraw, { passive: false })
        canvas.addEventListener('touchend', endDraw)
      }

      var clearBtn = $('#btn-clear-signature', detailEl)
      if (clearBtn) {
        clearBtn.addEventListener('click', function () {
          draft.strokes = []
          redrawStrokes()
        })
      }

      var undoBtn = $('#btn-undo-signature', detailEl)
      if (undoBtn) {
        undoBtn.addEventListener('click', function () {
          if (draft.strokes && draft.strokes.length) {
            draft.strokes.pop()
            redrawStrokes()
          }
        })
      }
    }

    function renderDriverStopDetail(stop) {
      if (!stop) {
        detailEl.innerHTML =
          '<div class="panel-card" data-testid="stop-detail-panel"><div class="empty-state"><span>یک سفارش از مسیر امروز انتخاب کنید.</span></div></div>'
        return
      }

      var draft = state.deliveryDraft
      var isDelivered = stop.status === 'DELIVERED' || stop.status === 'DELIVERED_WITH_DISCREPANCY'

      if (isDelivered && stop.proof) {
        var doneRows = (stop.items || [])
          .map(function (it) {
            var diff = (it.deliveredQty == null ? it.plannedQty : it.deliveredQty) - it.plannedQty
            return (
              '<tr><td>' +
              escapeHtml(it.name) +
              '</td><td>' +
              toFaDigits(it.plannedQty) +
              '</td><td>' +
              toFaDigits(it.deliveredQty == null ? it.plannedQty : it.deliveredQty) +
              '</td><td>' +
              (diff === 0 ? 'بدون اختلاف' : toFaDigits(diff)) +
              '</td></tr>'
            )
          })
          .join('')

        detailEl.innerHTML =
          '<div class="panel-card" data-testid="stop-detail-panel">' +
          '<div class="panel-head-row"><div><h3>' +
          escapeHtml(stop.shopName) +
          '</h3><p class="panel-sub">' +
          escapeHtml(stop.code + ' · تحویل ثبت‌شده در ' + stop.proof.deliveredAt) +
          '</p></div>' +
          statusBadgeHtml(stop.status) +
          '</div>' +
          '<p class="alert alert--success" style="margin:0">تحویل با موفقیت ثبت شد و مدرک تحویل قفل گردید.</p>' +
          '<div class="table-scroll"><table class="item-table"><thead><tr><th>کالا</th><th>درخواستی</th><th>تحویلی واقعی</th><th>اختلاف</th></tr></thead><tbody>' +
          doneRows +
          '</tbody></table></div>' +
          (stop.discrepancyReason
            ? '<div class="discrepancy-box"><strong>اختلاف ثبت‌شده: ' +
              escapeHtml(stop.discrepancyReason) +
              '</strong><span>' +
              escapeHtml(stop.discrepancyNote || '') +
              '</span></div>'
            : '') +
          '<img class="signature-preview-img" src="' +
          escapeHtml(stop.proof.signatureDataUrl) +
          '" alt="امضای دستی ثبت‌شده مغازه‌دار" />' +
          '<div class="photo-grid">' +
          (stop.proof.cargoPhotoUrl
            ? '<div class="photo-slot"><strong>عکس بار</strong><img class="photo-thumb" src="' +
              escapeHtml(stop.proof.cargoPhotoUrl) +
              '" alt="عکس بار" /></div>'
            : '') +
          (stop.proof.receiptPhotoUrl
            ? '<div class="photo-slot"><strong>عکس رسید</strong><img class="photo-thumb" src="' +
              escapeHtml(stop.proof.receiptPhotoUrl) +
              '" alt="عکس رسید" /></div>'
            : '') +
          '</div>' +
          '<button type="button" class="btn btn--soft btn--sm" id="btn-driver-download-receipt">مشاهده و دانلود رسید</button>' +
          '</div>'

        var dlDone = $('#btn-driver-download-receipt', detailEl)
        if (dlDone) {
          dlDone.addEventListener('click', function () {
            downloadReceiptFile(stop)
            showNotice('success', 'رسید دانلود شد', 'نسخه قابل چاپ رسید ' + stop.code + ' ذخیره شد.')
          })
        }
        return
      }

      var hasAnyDiff = (stop.items || []).some(function (it, idx) {
        return Number(draft.qtys[idx]) !== Number(it.plannedQty)
      })

      var qtyRows = (stop.items || [])
        .map(function (it, idx) {
          var actual = Number(draft.qtys[idx])
          var diff = actual - Number(it.plannedQty)
          return (
            '<tr><td>' +
            escapeHtml(it.name) +
            '</td><td>' +
            toFaDigits(it.plannedQty) +
            ' ' +
            escapeHtml(it.unit) +
            '</td><td><input type="text" inputmode="numeric" class="field-control" style="min-height:38px;max-width:86px" data-actual-qty-idx="' +
            idx +
            '" aria-label="مقدار واقعی تحویل ' +
            escapeHtml(it.name) +
            '" value="' +
            escapeHtml(String(actual)) +
            '" /></td><td>' +
            (diff === 0
              ? '<span style="color:var(--success)">۰</span>'
              : '<strong style="color:var(--danger)">' + toFaDigits(diff) + '</strong>') +
            '</td></tr>'
          )
        })
        .join('')

      var discrepancyBlock = hasAnyDiff
        ? '<div class="discrepancy-box">' +
          '<strong>اختلاف بین مقدار درخواستی و تحویلی شناسایی شد</strong>' +
          '<label class="field-label" for="driver-discrepancy-reason">علت اختلاف</label>' +
          '<select id="driver-discrepancy-reason" class="field-control">' +
          '<option value="">انتخاب علت…</option>' +
          ['کسری در بارگیری', 'آسیب‌دیدگی کالا', 'عدم پذیرش بخشی از بار توسط مغازه‌دار', 'سایر']
            .map(function (r) {
              return '<option value="' + r + '"' + (draft.discrepancyReason === r ? ' selected' : '') + '>' + r + '</option>'
            })
            .join('') +
          '</select>' +
          '<input id="driver-discrepancy-note" class="field-control" type="text" placeholder="توضیح تکمیلی اختلاف (اختیاری)" value="' +
          escapeHtml(draft.discrepancyNote) +
          '" /></div>'
        : ''

      detailEl.innerHTML =
        '<div class="panel-card" data-testid="stop-detail-panel">' +
        '<div class="panel-head-row"><div><h3>' +
        escapeHtml(stop.shopName) +
        '</h3><p class="panel-sub">' +
        escapeHtml(stop.code + ' · ' + stop.shopAddress) +
        '</p></div>' +
        statusBadgeHtml(stop.status) +
        '</div>' +
        '<div class="detail-section"><h4>۱. ثبت وضعیت مسیر و زمان</h4>' +
        '<div class="action-row">' +
        '<button type="button" class="btn btn--soft btn--sm" id="btn-mark-picked">ثبت بارگیری</button>' +
        '<button type="button" class="btn btn--soft btn--sm" id="btn-mark-enroute">در مسیر مغازه</button>' +
        '<button type="button" class="btn btn--warn btn--sm" id="btn-mark-delay">ثبت تأخیر</button>' +
        '</div></div>' +
        '<div class="detail-section"><h4>۲. ثبت مقدار واقعی تحویل و اختلاف</h4>' +
        '<div class="table-scroll"><table class="item-table"><thead><tr><th>کالا</th><th>درخواستی</th><th>مقدار واقعی تحویل</th><th>اختلاف</th></tr></thead><tbody>' +
        qtyRows +
        '</tbody></table></div>' +
        discrepancyBlock +
        '</div>' +
        '<div class="detail-section"><h4>۳. عکس بار و عکس رسید</h4>' +
        '<div class="photo-grid">' +
        '<div class="photo-slot"><label class="field-label" for="cargo-photo-input">عکس بار</label>' +
        '<input id="cargo-photo-input" type="file" accept="image/*" />' +
        (draft.cargoPhotoUrl
          ? '<img class="photo-thumb" src="' + escapeHtml(draft.cargoPhotoUrl) + '" alt="پیش‌نمایش عکس بار" />'
          : '') +
        '</div>' +
        '<div class="photo-slot"><label class="field-label" for="receipt-photo-input">عکس رسید</label>' +
        '<input id="receipt-photo-input" type="file" accept="image/*" />' +
        (draft.receiptPhotoUrl
          ? '<img class="photo-thumb" src="' + escapeHtml(draft.receiptPhotoUrl) + '" alt="پیش‌نمایش عکس رسید" />'
          : '') +
        '</div></div>' +
        '<button type="button" class="btn btn--soft btn--sm" id="btn-attach-sample-photos">ثبت تصویر نمونه بار و رسید</button>' +
        '</div>' +
        '<div class="detail-section"><h4>۴. تأیید کد OTP مغازه‌دار (کد نمایشی: ۱۲۳۴۵۶)</h4>' +
        '<div class="action-row">' +
        '<input id="driver-otp-input" class="field-control" style="max-width:170px" type="text" inputmode="numeric" maxlength="6" aria-label="کد تأیید مغازه‌دار" placeholder="123456" />' +
        '<button type="button" class="btn btn--soft btn--sm" id="btn-verify-driver-otp">تأیید کد</button>' +
        '</div>' +
        (draft.otpError ? '<p class="field-error" id="driver-otp-error">' + escapeHtml(draft.otpError) + '</p>' : '') +
        (draft.otpVerified
          ? '<p class="panel-sub" style="color:var(--success);font-weight:700">کد مغازه‌دار با موفقیت تأیید شد.</p>'
          : '') +
        '</div>' +
        '<div class="detail-section"><h4>۵. امضای دستی مغازه‌دار با انگشت روی صفحه</h4>' +
        '<p class="panel-sub">این بوم برای رسم امضای دستی مغازه‌دار با انگشت یا قلم روی صفحه است (نه احراز هویت اثر انگشت).</p>' +
        '<div class="signature-pad-wrap">' +
        '<canvas id="signature-canvas" class="signature-canvas" data-testid="signature-canvas" aria-label="بوم امضای دستی مغازه‌دار با انگشت"></canvas>' +
        '<div class="action-row">' +
        '<button type="button" class="btn btn--soft btn--sm" id="btn-clear-signature">پاک کردن امضا</button>' +
        '<button type="button" class="btn btn--soft btn--sm" id="btn-undo-signature">برگشت یک خط</button>' +
        '</div></div>' +
        '<div class="field"><label class="field-label" for="driver-signer-name">نام تحویل‌گیرنده</label>' +
        '<input id="driver-signer-name" class="field-control" type="text" value="' +
        escapeHtml(draft.signerName) +
        '" placeholder="مثلاً حسین احمدی" /></div>' +
        '<button type="button" class="btn btn--primary" id="btn-complete-delivery">ثبت نهایی تحویل</button>' +
        '</div></div>'

      // Bindings for Driver POD flow
      var pickedBtn = $('#btn-mark-picked', detailEl)
      if (pickedBtn) {
        pickedBtn.addEventListener('click', function () {
          stop.status = 'PICKED_UP'
          stop.timeline.push({ label: 'بارگیری از انبار ثبت شد', at: currentTimeLabel() })
          saveWorkspace(store)
          showNotice('success', 'بارگیری ثبت شد', 'وضعیت سفارش ' + stop.code + ' به «بارگیری‌شده» تغییر یافت.')
          renderDriverWorkspace()
        })
      }

      var enRouteBtn = $('#btn-mark-enroute', detailEl)
      if (enRouteBtn) {
        enRouteBtn.addEventListener('click', function () {
          stop.status = 'EN_ROUTE'
          stop.timeline.push({ label: 'راننده در مسیر مغازه است', at: currentTimeLabel() })
          saveWorkspace(store)
          showNotice('success', 'وضعیت مسیر ثبت شد', 'مغازه‌دار وضعیت «در مسیر» را مشاهده می‌کند.')
          renderDriverWorkspace()
        })
      }

      var delayBtn = $('#btn-mark-delay', detailEl)
      if (delayBtn) {
        delayBtn.addEventListener('click', function () {
          stop.timeline.push({ label: 'اعلام تأخیر ترافیک توسط راننده', at: currentTimeLabel() })
          saveWorkspace(store)
          showNotice('info', 'تأخیر ثبت شد', 'زمان تأخیر در تاریخچه سفارش ' + stop.code + ' ثبت شد.')
          renderDriverStopDetail(stop)
        })
      }

      $$('[data-actual-qty-idx]', detailEl).forEach(function (inp) {
        inp.addEventListener('change', function () {
          var idx = Number(inp.getAttribute('data-actual-qty-idx'))
          var val = Math.max(0, parseInt(toEnDigits(inp.value), 10) || 0)
          draft.qtys[idx] = val
          renderDriverStopDetail(stop)
        })
      })

      var reasonSel = $('#driver-discrepancy-reason', detailEl)
      if (reasonSel) {
        reasonSel.addEventListener('change', function () {
          draft.discrepancyReason = reasonSel.value
        })
      }

      var noteInp = $('#driver-discrepancy-note', detailEl)
      if (noteInp) {
        noteInp.addEventListener('input', function () {
          draft.discrepancyNote = noteInp.value
        })
      }

      function bindPhotoInput(inputId, fieldKey) {
        var inp = $('#' + inputId, detailEl)
        if (!inp) return
        inp.addEventListener('change', function () {
          var file = inp.files && inp.files[0]
          if (!file) return
          var reader = new FileReader()
          reader.onload = function () {
            draft[fieldKey] = String(reader.result || '')
            renderDriverStopDetail(stop)
          }
          reader.readAsDataURL(file)
        })
      }
      bindPhotoInput('cargo-photo-input', 'cargoPhotoUrl')
      bindPhotoInput('receipt-photo-input', 'receiptPhotoUrl')

      var samplePhotoBtn = $('#btn-attach-sample-photos', detailEl)
      if (samplePhotoBtn) {
        samplePhotoBtn.addEventListener('click', function () {
          draft.cargoPhotoUrl = makeSamplePhotoDataUrl('cargo', stop.code)
          draft.receiptPhotoUrl = makeSamplePhotoDataUrl('receipt', stop.code)
          renderDriverStopDetail(stop)
        })
      }

      var verifyOtpBtn = $('#btn-verify-driver-otp', detailEl)
      if (verifyOtpBtn) {
        verifyOtpBtn.addEventListener('click', function () {
          var otpVal = toEnDigits(($('#driver-otp-input', detailEl) || {}).value || '').trim()
          if (otpVal !== DEMO_DELIVERY_OTP) {
            draft.otpVerified = false
            draft.otpError = 'کد تأیید درست نیست. کد نمایشی ۱۲۳۴۵۶ را وارد کنید.'
            renderDriverStopDetail(stop)
            return
          }
          draft.otpVerified = true
          draft.otpError = ''
          renderDriverStopDetail(stop)
        })
      }

      var signerInp = $('#driver-signer-name', detailEl)
      if (signerInp) {
        signerInp.addEventListener('input', function () {
          draft.signerName = signerInp.value
        })
      }

      setupSignatureCanvas(draft)

      var completeBtn = $('#btn-complete-delivery', detailEl)
      if (completeBtn) {
        completeBtn.addEventListener('click', function () {
          if (!draft.otpVerified) {
            draft.otpError = 'ابتدا کد OTP مغازه‌دار را تأیید کنید.'
            showNotice('error', 'تأیید OTP لازم است', 'لطفاً کد ۶ رقمی مغازه‌دار را تأیید کنید.')
            renderDriverStopDetail(stop)
            return
          }
          if (!draft.strokes || !draft.strokes.length || !draft.signatureDataUrl) {
            showNotice('error', 'امضای دستی ثبت نشده است', 'مغازه‌دار باید با انگشت روی بوم امضا رسم کند.')
            return
          }
          var signer = (draft.signerName || '').trim()
          if (!signer) {
            showNotice('error', 'نام تحویل‌گیرنده الزامی است', 'نام شخص امضاکننده را وارد کنید.')
            return
          }

          var diffFound = false
          stop.items.forEach(function (it, idx) {
            var qVal = Number(draft.qtys[idx])
            it.deliveredQty = qVal
            if (qVal !== Number(it.plannedQty)) diffFound = true
          })

          if (diffFound && !draft.discrepancyReason) {
            showNotice('error', 'علت اختلاف را انتخاب کنید', 'مقدار تحویلی با مقدار درخواستی متفاوت است؛ علت اختلاف الزامی است.')
            return
          }

          var nowStamp = currentTimeLabel()
          stop.discrepancyReason = diffFound ? draft.discrepancyReason : ''
          stop.discrepancyNote = diffFound ? draft.discrepancyNote : ''
          stop.status = diffFound ? 'DELIVERED_WITH_DISCREPANCY' : 'DELIVERED'
          stop.proof = {
            signerName: signer,
            otpVerified: true,
            deliveredAt: nowStamp,
            signatureDataUrl: draft.signatureDataUrl,
            cargoPhotoUrl: draft.cargoPhotoUrl || makeSamplePhotoDataUrl('cargo', stop.code),
            receiptPhotoUrl: draft.receiptPhotoUrl || makeSamplePhotoDataUrl('receipt', stop.code),
            sealHash: makeSealHash(stop.code + '|' + nowStamp + '|' + signer),
          }
          stop.timeline.push({
            label:
              (diffFound ? 'تحویل نهایی با ثبت اختلاف اقلام' : 'تحویل کامل') +
              ' و امضای دستی (' +
              signer +
              ')',
            at: nowStamp,
          })

          saveWorkspace(store)
          showNotice('success', 'تحویل با موفقیت ثبت شد', 'رسید دیجیتال و امضای دستی برای ' + stop.code + ' قفل و ذخیره شد.')
          renderDriverWorkspace()
        })
      }
    }

    /* ------------------------------------------- SHOPKEEPER: Incoming & Cheques */

    function renderShopkeeperDeliveries() {
      layoutEl.classList.remove('is-full')
      detailEl.hidden = false

      var dists = visibleDistributionsForUser(store, user)
      var q = normalizeSearch(state.listSearch)
      var filtered = dists.filter(function (d) {
        var isDone = d.status === 'DELIVERED' || d.status === 'DELIVERED_WITH_DISCREPANCY'
        if (state.listFilter === 'INCOMING' && isDone) return false
        if (state.listFilter === 'DONE' && !isDone) return false
        if (!q) return true
        return (
          normalizeSearch(
            [
              d.code,
              d.wholesalerName,
              d.shopName,
              d.driverName,
              (d.items || [])
                .map(function (it) {
                  return it.name
                })
                .join(' '),
            ].join(' ')
          ).indexOf(q) !== -1
        )
      })

      if (
        (!state.selectedDistId ||
          !dists.some(function (d) {
            return d.id === state.selectedDistId
          })) &&
        filtered.length
      ) {
        state.selectedDistId = filtered[0].id
      }

      primaryEl.innerHTML =
        '<div class="panel-card">' +
        '<div class="panel-head-row"><div><h2>بارهای در راه و تحویلی</h2><p class="panel-sub">مشاهده کالاهای ارسالی عمده‌فروش، تطبیق مقدار و دانلود رسید امضاشده</p></div></div>' +
        '<div class="toolbar">' +
        '<input type="search" id="shopkeeper-dist-search" class="field-control" aria-label="جستجوی سفارش یا عمده‌فروش" placeholder="جستجو: نام عمده‌فروش، کالا یا کد سفارش…" value="' +
        escapeHtml(state.listSearch) +
        '" />' +
        '<div class="filter-pills">' +
        '<button type="button" class="filter-pill' +
        (state.listFilter === 'ALL' ? ' is-active' : '') +
        '" data-shop-filter="ALL">همه</button>' +
        '<button type="button" class="filter-pill' +
        (state.listFilter === 'INCOMING' ? ' is-active' : '') +
        '" data-shop-filter="INCOMING">در راه</button>' +
        '<button type="button" class="filter-pill' +
        (state.listFilter === 'DONE' ? ' is-active' : '') +
        '" data-shop-filter="DONE">تحویل‌شده</button>' +
        '</div></div>' +
        '<div class="data-list">' +
        (filtered.length
          ? filtered
              .map(function (d) {
                var selectedCls = d.id === state.selectedDistId ? ' is-selected' : ''
                return (
                  '<button type="button" class="data-row' +
                  selectedCls +
                  '" data-testid="incoming-shipment-card" data-select-shop-dist="' +
                  escapeHtml(d.id) +
                  '">' +
                  '<div class="data-row-top"><strong>' +
                  escapeHtml(d.wholesalerName + ' · ' + d.code) +
                  '</strong>' +
                  statusBadgeHtml(d.status) +
                  '</div>' +
                  '<div class="data-row-meta"><span>مغازه: ' +
                  escapeHtml(d.shopName) +
                  '</span><span>راننده: ' +
                  escapeHtml(d.driverName || 'در انتظار تخصیص') +
                  '</span><span>' +
                  escapeHtml(d.dateJalali) +
                  '</span></div></button>'
                )
              })
              .join('')
          : '<div class="empty-state"><span>سفارشی با این جستجو پیدا نشد.</span></div>') +
        '</div></div>'

      var searchEl = $('#shopkeeper-dist-search', primaryEl)
      if (searchEl) {
        searchEl.addEventListener('input', function () {
          state.listSearch = searchEl.value
          renderShopkeeperDeliveries()
          var fresh = $('#shopkeeper-dist-search', primaryEl)
          if (fresh) {
            fresh.focus()
            fresh.setSelectionRange(fresh.value.length, fresh.value.length)
          }
        })
      }

      $$('[data-shop-filter]', primaryEl).forEach(function (pill) {
        pill.addEventListener('click', function () {
          state.listFilter = pill.getAttribute('data-shop-filter')
          renderShopkeeperDeliveries()
        })
      })

      $$('[data-select-shop-dist]', primaryEl).forEach(function (card) {
        card.addEventListener('click', function () {
          selectDistribution(card.getAttribute('data-select-shop-dist'))
        })
      })

      var dist = dists.filter(function (d) {
        return d.id === state.selectedDistId
      })[0]
      if (!dist) {
        detailEl.innerHTML =
          '<div class="panel-card" data-testid="shipment-items-list"><div class="empty-state"><span>یک سفارش را انتخاب کنید.</span></div></div>'
        return
      }

      var itemRows = (dist.items || [])
        .map(function (it) {
          var del = it.deliveredQty == null ? 'در راه' : toFaDigits(it.deliveredQty)
          var diff =
            it.deliveredQty == null
              ? '—'
              : it.deliveredQty - it.plannedQty === 0
                ? 'بدون اختلاف'
                : toFaDigits(it.deliveredQty - it.plannedQty)
          return (
            '<tr><td>' +
            escapeHtml(it.name) +
            '</td><td>' +
            toFaDigits(it.plannedQty) +
            '</td><td>' +
            del +
            '</td><td>' +
            diff +
            '</td></tr>'
          )
        })
        .join('')

      detailEl.innerHTML =
        '<div class="panel-card" data-testid="shipment-items-list">' +
        '<div class="panel-head-row"><div><h3>' +
        escapeHtml(dist.wholesalerName + ' — ' + dist.code) +
        '</h3><p class="panel-sub">راننده: ' +
        escapeHtml(dist.driverName || 'در انتظار تخصیص') +
        ' · ' +
        escapeHtml(dist.shopName) +
        '</p></div>' +
        statusBadgeHtml(dist.status) +
        '</div>' +
        '<table class="item-table"><thead><tr><th>کالا</th><th>درخواستی</th><th>تحویلی واقعی</th><th>اختلاف</th></tr></thead><tbody>' +
        itemRows +
        '</tbody></table>' +
        (dist.discrepancyReason
          ? '<div class="discrepancy-box"><strong>اختلاف ثبت‌شده: ' +
            escapeHtml(dist.discrepancyReason) +
            '</strong><span>' +
            escapeHtml(dist.discrepancyNote || '') +
            '</span></div>'
          : '') +
        (dist.proof
          ? '<div class="detail-section"><h4>رسید تحویل و امضای دستی</h4>' +
            '<p class="panel-sub">امضاکننده: ' +
            escapeHtml(dist.proof.signerName) +
            ' · زمان: ' +
            escapeHtml(dist.proof.deliveredAt) +
            '</p>' +
            '<img class="signature-preview-img" src="' +
            escapeHtml(dist.proof.signatureDataUrl) +
            '" alt="امضای دستی تحویل" />' +
            '<div class="action-row">' +
            '<button type="button" class="btn btn--primary btn--sm" id="btn-shopkeeper-download-receipt">دانلود رسید</button>' +
            '</div></div>'
          : '<div class="detail-section"><div class="auto-dispatch-box"><strong>کد تحویل (OTP) برای ارائه به راننده: ۱۲۳۴۵۶</strong><br/>پس از تحویل و امضای دستی، رسید نهایی در همین صفحه قابل دانلود خواهد بود.</div>' +
            '<div class="action-row"><button type="button" class="btn btn--soft btn--sm" id="btn-shopkeeper-report-issue">ثبت یادداشت / اختلاف مغازه‌دار</button></div></div>') +
        '</div>'

      var dlBtn = $('#btn-shopkeeper-download-receipt', detailEl)
      if (dlBtn) {
        dlBtn.addEventListener('click', function () {
          downloadReceiptFile(dist)
          showNotice('success', 'رسید دانلود شد', 'رسید تحویل سفارش ' + dist.code + ' آماده و ذخیره شد.')
        })
      }

      var issueBtn = $('#btn-shopkeeper-report-issue', detailEl)
      if (issueBtn) {
        issueBtn.addEventListener('click', function () {
          dist.timeline.push({ label: 'یادداشت بررسی مغازه‌دار ثبت شد', at: currentTimeLabel() })
          saveWorkspace(store)
          showNotice('info', 'یادداشت ثبت شد', 'یادداشت مغازه‌دار برای سفارش ' + dist.code + ' ثبت گردید.')
        })
      }
    }

    function renderShopkeeperCheques() {
      layoutEl.classList.remove('is-full')
      detailEl.hidden = false

      var cheques = visibleChequesForUser(store, user)
      var q = normalizeSearch(state.chequeSearch)
      var filtered = cheques.filter(function (c) {
        if (!q) return true
        return normalizeSearch([c.serial, c.bank, c.wholesalerName, c.dueDate].join(' ')).indexOf(q) !== -1
      })

      if (!filtered.some(function (c) { return c.id === state.selectedChequeId }) && filtered.length) {
        state.selectedChequeId = filtered[0].id
      }

      primaryEl.innerHTML =
        '<div class="panel-card">' +
        '<div class="panel-head-row"><div><h2>چک‌های من</h2><p class="panel-sub">مشاهده سررسید، یادآورهای پرداخت و وضعیت پاس‌شدن یا برگشت</p></div></div>' +
        '<input type="search" id="shopkeeper-cheque-search" class="field-control" aria-label="جستجوی چک‌های من" placeholder="جستجوی سریال چک یا نام بانک…" value="' +
        escapeHtml(state.chequeSearch) +
        '" />' +
        '<div class="data-list" data-testid="shopkeeper-cheques-list">' +
        (filtered.length
          ? filtered
              .map(function (c) {
                var selectedCls = c.id === state.selectedChequeId ? ' is-selected' : ''
                return (
                  '<button type="button" class="data-row' +
                  selectedCls +
                  '" data-select-shop-cheque="' +
                  escapeHtml(c.id) +
                  '">' +
                  '<div class="data-row-top"><strong>سریال ' +
                  toFaDigits(c.serial) +
                  ' · ' +
                  escapeHtml(c.bank) +
                  '</strong>' +
                  statusBadgeHtml(c.status, CHEQUE_STATUS_META) +
                  '</div>' +
                  '<div class="data-row-meta"><span>' +
                  formatMoneyIRR(c.amount) +
                  '</span><span>سررسید: ' +
                  escapeHtml(c.dueDate) +
                  '</span></div></button>'
                )
              })
              .join('')
          : '<div class="empty-state"><span>چکی پیدا نشد.</span></div>') +
        '</div></div>'

      var searchEl = $('#shopkeeper-cheque-search', primaryEl)
      if (searchEl) {
        searchEl.addEventListener('input', function () {
          state.chequeSearch = searchEl.value
          renderShopkeeperCheques()
          var fresh = $('#shopkeeper-cheque-search', primaryEl)
          if (fresh) {
            fresh.focus()
            fresh.setSelectionRange(fresh.value.length, fresh.value.length)
          }
        })
      }

      $$('[data-select-shop-cheque]', primaryEl).forEach(function (btn) {
        btn.addEventListener('click', function () {
          state.selectedChequeId = btn.getAttribute('data-select-shop-cheque')
          renderShopkeeperCheques()
        })
      })

      var chq = cheques.filter(function (c) {
        return c.id === state.selectedChequeId
      })[0]
      if (!chq) {
        detailEl.innerHTML = '<div class="panel-card"><div class="empty-state"><span>یک چک را انتخاب کنید.</span></div></div>'
        return
      }

      detailEl.innerHTML =
        '<div class="panel-card">' +
        '<div class="panel-head-row"><div><h3>چک ' +
        toFaDigits(chq.serial) +
        '</h3><p class="panel-sub">' +
        escapeHtml(chq.bank + ' · به نفع ' + chq.wholesalerName) +
        '</p></div>' +
        statusBadgeHtml(chq.status, CHEQUE_STATUS_META) +
        '</div>' +
        '<div class="kpi-strip">' +
        '<div class="kpi-box"><span>مبلغ</span><strong>' +
        formatMoneyIRR(chq.amount) +
        '</strong></div>' +
        '<div class="kpi-box"><span>سررسید</span><strong>' +
        escapeHtml(chq.dueDate) +
        '</strong></div></div>' +
        '<div class="detail-section">' +
        (chq.shopkeeperConfirmed
          ? '<p class="panel-sub" style="color:var(--success);font-weight:700">تحویل چک توسط شما تأیید شده است.</p>'
          : '<button type="button" class="btn btn--primary btn--sm" id="btn-confirm-cheque-handover">تأیید تحویل چک</button>') +
        '</div>' +
        '<div class="detail-section"><h4>یادآوری‌ها و وضعیت</h4><ul class="timeline">' +
        (chq.events || [])
          .map(function (ev) {
            return '<li><span>' + escapeHtml(ev.label) + '</span><span>' + escapeHtml(ev.at) + '</span></li>'
          })
          .join('') +
        '</ul></div></div>'

      var confirmBtn = $('#btn-confirm-cheque-handover', detailEl)
      if (confirmBtn) {
        confirmBtn.addEventListener('click', function () {
          chq.shopkeeperConfirmed = true
          chq.events.push({ label: 'تأیید تحویل چک توسط مغازه‌دار', at: currentTimeLabel() })
          saveWorkspace(store)
          showNotice('success', 'تحویل چک تأیید شد', 'تأیید شما برای چک سریال ' + toFaDigits(chq.serial) + ' ثبت شد.')
          renderShopkeeperCheques()
        })
      }
    }

    /* -------------------------------------------------- SHARED: Daily/Monthly */

    function renderReports() {
      layoutEl.classList.add('is-full')
      detailEl.hidden = true

      var dists = visibleDistributionsForUser(store, user)
      var scopedDists =
        state.reportPeriod === 'DAILY'
          ? dists.filter(function (d) {
              return d.isToday
            })
          : dists

      var deliveredCount = scopedDists.filter(function (d) {
        return d.status === 'DELIVERED' || d.status === 'DELIVERED_WITH_DISCREPANCY'
      }).length
      var discrepancyCount = scopedDists.filter(function (d) {
        return d.status === 'DELIVERED_WITH_DISCREPANCY'
      }).length

      var totalPlanned = 0
      var totalDelivered = 0
      scopedDists.forEach(function (d) {
        var st = computeDiscrepancyStats(d)
        totalPlanned += st.plannedTotal
        if (d.proof) totalDelivered += st.deliveredTotal
      })

      var cheques = visibleChequesForUser(store, user)
      var clearedSum = 0
      var pendingChequeSum = 0
      var bouncedSum = 0
      cheques.forEach(function (c) {
        if (c.status === 'CLEARED') clearedSum += Number(c.amount) || 0
        else if (c.status === 'BOUNCED') bouncedSum += Number(c.amount) || 0
        else pendingChequeSum += Number(c.amount) || 0
      })

      var rows = scopedDists
        .map(function (d) {
          var st = computeDiscrepancyStats(d)
          return (
            '<tr><td><button type="button" class="link-button" data-report-dist="' +
            escapeHtml(d.id) +
            '">' +
            escapeHtml(d.code) +
            '</button></td><td>' +
            escapeHtml(d.shopName) +
            '</td><td>' +
            escapeHtml(d.driverName || '—') +
            '</td><td>' +
            toFaDigits(st.plannedTotal) +
            '</td><td>' +
            (d.proof ? toFaDigits(st.deliveredTotal) : '—') +
            '</td><td>' +
            statusBadgeHtml(d.status) +
            '</td></tr>'
          )
        })
        .join('')

      primaryEl.innerHTML =
        '<div class="panel-card">' +
        '<div class="panel-head-row"><div><h2>گزارش روزانه و ماهانه</h2><p class="panel-sub">خلاصه توزیع کالا، مغایرت مقدار تحویلی و وضعیت چک‌ها (چک تا زمان پاس‌شدن نقد محسوب نمی‌شود)</p></div>' +
        '<div class="action-row">' +
        '<button type="button" class="filter-pill' +
        (state.reportPeriod === 'DAILY' ? ' is-active' : '') +
        '" data-report-period="DAILY">گزارش روزانه (امروز)</button>' +
        '<button type="button" class="filter-pill' +
        (state.reportPeriod === 'MONTHLY' ? ' is-active' : '') +
        '" data-report-period="MONTHLY">گزارش ماهانه (آذر ۱۴۰۵)</button>' +
        '<button type="button" class="btn btn--soft btn--sm" id="btn-download-csv">دانلود خروجی CSV</button>' +
        '</div></div>' +
        '<div class="kpi-strip">' +
        '<div class="kpi-box"><span>کل لیست‌های توزیع</span><strong>' +
        toFaDigits(scopedDists.length) +
        '</strong></div>' +
        '<div class="kpi-box"><span>تحویل‌شده</span><strong>' +
        toFaDigits(deliveredCount) +
        '</strong></div>' +
        '<div class="kpi-box"><span>دارای اختلاف تعداد</span><strong>' +
        toFaDigits(discrepancyCount) +
        '</strong></div>' +
        '<div class="kpi-box"><span>درخواستی / تحویلی ثبت‌شده</span><strong>' +
        toFaDigits(totalPlanned) +
        ' / ' +
        toFaDigits(totalDelivered) +
        '</strong></div>' +
        (user.accountType !== 'DRIVER'
          ? '<div class="kpi-box"><span>چک‌های پاس‌شده (نقد)</span><strong>' +
            formatMoneyIRR(clearedSum) +
            '</strong></div>' +
            '<div class="kpi-box"><span>در جریان وصول / برگشتی</span><strong>' +
            formatMoneyIRR(pendingChequeSum + bouncedSum) +
            '</strong></div>'
          : '') +
        '</div>' +
        '<div class="table-scroll"><table class="item-table"><thead><tr><th>کد</th><th>مغازه</th><th>راننده</th><th>درخواستی</th><th>تحویلی واقعی</th><th>وضعیت</th></tr></thead><tbody>' +
        (rows || '<tr><td colspan="6">موردی برای این بازه وجود ندارد.</td></tr>') +
        '</tbody></table></div></div>'

      $$('[data-report-period]', primaryEl).forEach(function (btn) {
        btn.addEventListener('click', function () {
          state.reportPeriod = btn.getAttribute('data-report-period')
          renderReports()
        })
      })

      $$('[data-report-dist]', primaryEl).forEach(function (btn) {
        btn.addEventListener('click', function () {
          var targetTab =
            user.accountType === 'WHOLESALE_OWNER'
              ? 'owner-distributions'
              : user.accountType === 'DRIVER'
                ? 'driver-route'
                : 'shopkeeper-deliveries'
          selectDistribution(btn.getAttribute('data-report-dist'), targetTab)
        })
      })

      var csvBtn = $('#btn-download-csv', primaryEl)
      if (csvBtn) {
        csvBtn.addEventListener('click', function () {
          var lines = ['Code,Shop,Driver,PlannedQty,DeliveredQty,Status,Date']
          scopedDists.forEach(function (d) {
            var st = computeDiscrepancyStats(d)
            lines.push(
              [
                d.code,
                '"' + String(d.shopName).replace(/"/g, '""') + '"',
                '"' + String(d.driverName || '').replace(/"/g, '""') + '"',
                st.plannedTotal,
                d.proof ? st.deliveredTotal : '',
                d.status,
                d.dateJalali,
              ].join(',')
            )
          })
          triggerDownload('barino-report-' + state.reportPeriod.toLowerCase() + '.csv', '\uFEFF' + lines.join('\n'), 'text/csv;charset=utf-8')
          showNotice('success', 'فایل گزارش ذخیره شد', 'گزارش با فرمت CSV آماده و دانلود شد.')
        })
      }
    }

    function downloadReceiptFile(dist) {
      var stats = computeDiscrepancyStats(dist)
      var html =
        '<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"/><title>رسید ' +
        escapeHtml(dist.code) +
        '</title></head><body style="font-family:Tahoma,sans-serif;padding:24px;line-height:1.9">' +
        '<h1>رسید دیجیتال تحویل کالا — بارینو</h1>' +
        '<p><strong>کد توزیع:</strong> ' +
        escapeHtml(dist.code) +
        ' | <strong>عمده‌فروشی:</strong> ' +
        escapeHtml(dist.wholesalerName) +
        '</p>' +
        '<p><strong>مغازه:</strong> ' +
        escapeHtml(dist.shopName) +
        ' | <strong>راننده:</strong> ' +
        escapeHtml(dist.driverName) +
        '</p>' +
        '<p><strong>زمان تحویل:</strong> ' +
        escapeHtml((dist.proof && dist.proof.deliveredAt) || dist.dateJalali) +
        ' | <strong>مهر شواهد:</strong> ' +
        escapeHtml((dist.proof && dist.proof.sealHash) || '—') +
        '</p>' +
        '<p><strong>جمع درخواستی:</strong> ' +
        toFaDigits(stats.plannedTotal) +
        ' | <strong>جمع تحویلی:</strong> ' +
        toFaDigits(stats.deliveredTotal) +
        '</p>' +
        (dist.proof && dist.proof.signatureDataUrl
          ? '<p><strong>امضای دستی مغازه‌دار:</strong><br/><img src="' + dist.proof.signatureDataUrl + '" alt="امضا"/></p>'
          : '') +
        '</body></html>'
      triggerDownload('receipt-' + dist.code + '.html', html, 'text/html;charset=utf-8')
    }

    function triggerDownload(filename, content, mimeType) {
      try {
        var blob = new Blob([content], { type: mimeType })
        var url = URL.createObjectURL(blob)
        var a = document.createElement('a')
        a.href = url
        a.download = filename
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        window.setTimeout(function () {
          URL.revokeObjectURL(url)
        }, 1000)
      } catch (e) {
        /* ignore in headless environments if download blocked */
      }
    }

    /* ---------------------------------------------------- SHARED: Shops View */

    function renderShopsView() {
      layoutEl.classList.remove('is-full')
      detailEl.hidden = false

      var shops = visibleShopsForUser(store, user)
      var q = normalizeSearch(state.shopSearch)
      var filtered = shops.filter(function (s) {
        if (!q) return true
        return normalizeSearch([s.name, s.ownerName, s.mobile, s.address].join(' ')).indexOf(q) !== -1
      })

      if (!filtered.some(function (s) { return s.id === state.selectedShopId }) && filtered.length) {
        state.selectedShopId = filtered[0].id
      }

      var allDists = visibleDistributionsForUser(store, user)

      primaryEl.innerHTML =
        '<div class="panel-card">' +
        '<div class="panel-head-row"><div><h2>' +
        (user.accountType === 'SHOPKEEPER' ? 'پروفایل فروشگاه من' : 'دفتر مغازه‌ها') +
        '</h2><p class="panel-sub">مشاهده اطلاعات تماس، نشانی و سابقه سفارش‌های هر مغازه</p></div></div>' +
        '<input type="search" id="shop-directory-search" class="field-control" aria-label="جستجوی مغازه" placeholder="جستجوی نام مغازه، مالک، موبایل یا نشانی…" value="' +
        escapeHtml(state.shopSearch) +
        '" />' +
        '<div class="data-list" data-testid="shops-directory-list">' +
        (filtered.length
          ? filtered
              .map(function (s) {
                var shopDists = allDists.filter(function (d) {
                  return d.shopId === s.id || normalizeMobile(d.shopMobile) === normalizeMobile(s.mobile)
                })
                var selectedCls = s.id === state.selectedShopId ? ' is-selected' : ''
                return (
                  '<button type="button" class="data-row' +
                  selectedCls +
                  '" data-select-shop="' +
                  escapeHtml(s.id) +
                  '">' +
                  '<div class="data-row-top"><strong>' +
                  escapeHtml(s.name) +
                  '</strong><span class="status-badge status-badge--assigned">' +
                  toFaDigits(shopDists.length) +
                  ' سفارش</span></div>' +
                  '<div class="data-row-meta"><span>مسئول: ' +
                  escapeHtml(s.ownerName) +
                  '</span><span dir="ltr">' +
                  toFaDigits(s.mobile) +
                  '</span></div></button>'
                )
              })
              .join('')
          : '<div class="empty-state"><span>مغازه‌ای با این جستجو پیدا نشد.</span></div>') +
        '</div></div>'

      var searchEl = $('#shop-directory-search', primaryEl)
      if (searchEl) {
        searchEl.addEventListener('input', function () {
          state.shopSearch = searchEl.value
          renderShopsView()
          var fresh = $('#shop-directory-search', primaryEl)
          if (fresh) {
            fresh.focus()
            fresh.setSelectionRange(fresh.value.length, fresh.value.length)
          }
        })
      }

      $$('[data-select-shop]', primaryEl).forEach(function (row) {
        row.addEventListener('click', function () {
          state.selectedShopId = row.getAttribute('data-select-shop')
          renderShopsView()
        })
      })

      var shop = shops.filter(function (s) {
        return s.id === state.selectedShopId
      })[0]
      if (!shop) {
        detailEl.innerHTML =
          '<div class="panel-card"><div class="empty-state"><span>یک مغازه را انتخاب کنید.</span></div></div>'
        return
      }

      var shopOrders = allDists.filter(function (d) {
        return d.shopId === shop.id || normalizeMobile(d.shopMobile) === normalizeMobile(shop.mobile)
      })

      detailEl.innerHTML =
        '<div class="panel-card" data-testid="shop-detail-panel">' +
        '<div class="panel-head-row"><div><h3>' +
        escapeHtml(shop.name) +
        '</h3><p class="panel-sub">' +
        escapeHtml(shop.address) +
        '</p></div></div>' +
        '<div class="kpi-strip">' +
        '<div class="kpi-box"><span>نام مسئول</span><strong>' +
        escapeHtml(shop.ownerName) +
        '</strong></div>' +
        '<div class="kpi-box"><span>شماره تماس</span><strong dir="ltr">' +
        toFaDigits(shop.mobile) +
        '</strong></div></div>' +
        (user.accountType === 'WHOLESALE_OWNER'
          ? '<div class="action-row"><button type="button" class="btn btn--primary btn--sm" id="btn-shop-create-dist">ثبت لیست توزیع برای این مغازه</button></div>'
          : '') +
        '<div class="detail-section"><h4>سفارش‌ها و تحویل‌های این مغازه (' +
        toFaDigits(shopOrders.length) +
        ')</h4>' +
        (shopOrders.length
          ? shopOrders
              .map(function (st) {
                return (
                  '<button type="button" class="data-row" data-shop-jump-dist="' +
                  escapeHtml(st.id) +
                  '"><div class="data-row-top"><strong>' +
                  escapeHtml(st.code) +
                  '</strong>' +
                  statusBadgeHtml(st.status) +
                  '</div><div class="data-row-meta"><span>راننده: ' +
                  escapeHtml(st.driverName || 'تخصیص‌نشده') +
                  '</span><span>' +
                  escapeHtml(st.dateJalali) +
                  '</span></div></button>'
                )
              })
              .join('')
          : '<p class="panel-sub">هنوز سفارشی برای این مغازه ثبت نشده است.</p>') +
        '</div></div>'

      var createBtn = $('#btn-shop-create-dist', detailEl)
      if (createBtn) {
        createBtn.addEventListener('click', function () {
          state.activeTab = 'owner-distributions'
          state.activeSidebarKey = 'distributions'
          state.showNewDistForm = true
          state.distDraft.shopName = shop.name
          renderAll()
        })
      }

      $$('[data-shop-jump-dist]', detailEl).forEach(function (btn) {
        btn.addEventListener('click', function () {
          var targetTab =
            user.accountType === 'WHOLESALE_OWNER'
              ? 'owner-distributions'
              : user.accountType === 'DRIVER'
                ? 'driver-route'
                : 'shopkeeper-deliveries'
          state.activeSidebarKey = sidebarKeyForTab(targetTab)
          selectDistribution(btn.getAttribute('data-shop-jump-dist'), targetTab)
        })
      })
    }

    function renderAll() {
      applySidebarShellClasses()
      syncSidebarIndicators()
      renderTabs()
      renderGlobalSearchResults()

      if (state.activeTab === 'owner-distributions') renderOwnerDistributions()
      else if (state.activeTab === 'owner-drivers') renderOwnerDrivers()
      else if (state.activeTab === 'owner-cheques') renderOwnerCheques()
      else if (state.activeTab === 'driver-route' || state.activeTab === 'driver-delivery') renderDriverWorkspace()
      else if (state.activeTab === 'shopkeeper-deliveries') renderShopkeeperDeliveries()
      else if (state.activeTab === 'shopkeeper-cheques') renderShopkeeperCheques()
      else if (state.activeTab === 'shared-shops') renderShopsView()
      else renderReports()
    }

    renderAll()
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDashboard)
  } else {
    initDashboard()
  }
})()
