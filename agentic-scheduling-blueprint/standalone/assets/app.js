/* ==========================================================================
   Barino — Three-role Wholesale Distribution Workspace Runtime
   API-connected RTL runtime for standalone/dashboard.html backed by SQLite
   & RBAC (/api/v1/*). No mock data or credentials stored in browser storage.
   ========================================================================== */
;(function () {
  'use strict'

  var ROLE_LABELS = {
    WHOLESALE_OWNER: 'صاحب عمده‌فروشی',
    DRIVER: 'راننده',
    SHOPKEEPER: 'مغازه‌دار',
    INTERNAL_OPS: 'اپراتور داخلی',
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
    ASSIGNED: { label: 'در انتظار پذیرش', cls: 'pending' },
    PICKED_UP: { label: 'بارگیری‌شده', cls: 'assigned' },
    EN_ROUTE: { label: 'در مسیر', cls: 'en-route' },
    IN_TRANSIT: { label: 'در مسیر', cls: 'en-route' },
    DELIVERED: { label: 'تحویل‌شده', cls: 'delivered' },
    DELIVERED_WITH_DISCREPANCY: { label: 'تحویل با اختلاف', cls: 'discrepancy' },
    FAILED: { label: 'تحویل ناموفق', cls: 'failed' },
    CANCELLED: { label: 'لغوشده', cls: 'failed' },
  }

  var CHEQUE_STATUS_META = {
    REGISTERED: { label: 'ثبت‌شده', cls: 'pending' },
    IN_COLLECTION: { label: 'در جریان وصول', cls: 'collection' },
    CLEARED: { label: 'پاس‌شده', cls: 'cleared' },
    BOUNCED: { label: 'برگشت‌خورده', cls: 'bounced' },
    CANCELLED: { label: 'لغوشده', cls: 'failed' },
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

  function formatTodayJalaliHeader() {
    try {
      return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(new Date())
    } catch (e) {
      return 'چهارشنبه ۱۱ آذر ۱۴۰۵'
    }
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

  var API_BASE = (function () {
    if (typeof window === 'undefined' || !window.location) return 'http://localhost:3001'
    var loc = window.location
    if (loc.protocol === 'file:') return 'http://localhost:3001'
    var isLocal = loc.hostname === 'localhost' || loc.hostname === '127.0.0.1'
    if (isLocal && loc.port && loc.port !== '3001' && loc.port !== '3100') {
      return 'http://localhost:3001'
    }
    return ''
  })()

  function resolveApiUrl(url) {
    if (!API_BASE) return url
    return /^\/api\//.test(String(url || '')) ? API_BASE + url : url
  }

  function normalizeDistributionUrls(dist) {
    if (dist && dist.proof) {
      if (dist.proof.signatureDataUrl) dist.proof.signatureDataUrl = resolveApiUrl(dist.proof.signatureDataUrl)
      if (dist.proof.cargoPhotoUrl) dist.proof.cargoPhotoUrl = resolveApiUrl(dist.proof.cargoPhotoUrl)
      if (dist.proof.receiptPhotoUrl) dist.proof.receiptPhotoUrl = resolveApiUrl(dist.proof.receiptPhotoUrl)
    }
    return dist
  }

  function apiRequest(url, options) {
    var opts = Object.assign(
      {
        method: 'GET',
        credentials: API_BASE ? 'include' : 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Barino-Web',
        },
      },
      options || {}
    )
    return window
      .fetch(resolveApiUrl(url), opts)
      .then(function (response) {
        return response
          .json()
          .catch(function () {
            return {}
          })
          .then(function (data) {
            if (response.status === 401) {
              window.location.replace('login.html')
            }
            return { ok: response.ok, status: response.status, data: data || {} }
          })
      })
  }

  function tabsForRoleFallback(role) {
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

  function statusBadgeHtml(status, map, dist) {
    var meta = (map || STATUS_META)[status] || { label: status, cls: 'pending' }
    if (!map && dist && dist.status === 'ASSIGNED') {
      meta = dist.acceptedAtUtc
        ? { label: 'پذیرفته‌شده', cls: 'assigned' }
        : { label: 'در انتظار پذیرش', cls: 'pending' }
    }
    return '<span class="status-badge status-badge--' + escapeHtml(meta.cls) + '">' + escapeHtml(meta.label) + '</span>'
  }

  /* ------------------------------------------------------------------- boot */

  function initDashboard() {
    if (!document.body.classList.contains('dash')) return

    apiRequest('/api/v1/workspace')
      .then(function (resp) {
        if (!resp.ok || !resp.data || !resp.data.user) {
          window.location.replace('login.html')
          return
        }
        mountDashboard(resp.data)
      })
      .catch(function () {
        window.location.replace('login.html')
      })
  }

  function mountDashboard(workspacePayload) {
    var user = workspacePayload.user
    var menuConfig = workspacePayload.menuConfig || {}
    var allowedSidebarItems = Array.isArray(menuConfig.sidebarItems)
      ? menuConfig.sidebarItems
      : user.accountType === 'DRIVER'
        ? ['overview', 'distributions', 'route', 'delivery', 'shops', 'reports']
        : ['overview', 'distributions', 'route', 'delivery', 'shops', 'cheques', 'reports']
    var roleTabs =
      Array.isArray(menuConfig.tabs) && menuConfig.tabs.length
        ? menuConfig.tabs
        : tabsForRoleFallback(user.accountType)

    var name = user.fullName || 'کاربر بارینو'
    var store = {
      shops: workspacePayload.shops || [],
      products: workspacePayload.products || [],
      drivers: workspacePayload.drivers || [],
      distributions: (workspacePayload.distributions || []).map(normalizeDistributionUrls),
      cheques: workspacePayload.cheques || [],
    }
    var activeSignatureCleanup = null

    function upsertDistribution(dist) {
      if (!dist || !dist.id) return
      normalizeDistributionUrls(dist)
      var idx = -1
      for (var i = 0; i < store.distributions.length; i += 1) {
        if (store.distributions[i].id === dist.id) {
          idx = i
          break
        }
      }
      if (idx !== -1) store.distributions[idx] = dist
      else store.distributions.unshift(dist)
    }

    function upsertCheque(chq) {
      if (!chq || !chq.id) return
      var idx = -1
      for (var i = 0; i < store.cheques.length; i += 1) {
        if (store.cheques[i].id === chq.id) {
          idx = i
          break
        }
      }
      if (idx !== -1) store.cheques[idx] = chq
      else store.cheques.unshift(chq)
    }

    function visibleDistributions() {
      return store.distributions || []
    }

    function visibleCheques() {
      return user.accountType === 'DRIVER' ? [] : store.cheques || []
    }

    function visibleShops() {
      return store.shops || []
    }

    // Populate header & hero
    var topbarDate = $('#topbar-date')
    if (topbarDate) topbarDate.textContent = formatTodayJalaliHeader()

    var setName = $('#welcome-name')
    if (setName) setName.textContent = name.split(' ')[0] || name

    var headerName = $('#header-name')
    if (headerName) headerName.textContent = name

    var headerMobile = $('#header-mobile')
    if (headerMobile) headerMobile.textContent = toFaDigits(user.mobile)

    var avatar = $('#avatar')
    if (avatar) avatar.textContent = name.trim().charAt(0) || 'ب'

    var rolePill = $('#role-pill')
    if (rolePill) rolePill.textContent = ROLE_LABELS[user.accountType] || user.roleLabel || 'کاربر بارینو'

    var heroCopy = $('#hero-copy')
    if (heroCopy) {
      heroCopy.textContent = HERO_COPIES[user.accountType] || 'به دفتر کار بارینو خوش آمدید.'
    }

    $$('[data-role]').forEach(function (element) {
      element.hidden = element.getAttribute('data-role') !== user.accountType
    })

    function performLogout() {
      apiRequest('/api/v1/auth/logout', { method: 'POST', body: '{}' }).finally(function () {
        window.location.replace('login.html')
      })
    }

    var logout = $('#logout')
    if (logout) {
      logout.addEventListener('click', performLogout)
    }

    // Populate sidebar user card & RBAC role-based menu visibility
    var sbUserName = $('#sidebar-user-name')
    if (sbUserName) sbUserName.textContent = name
    var sbUserMobile = $('#sidebar-user-mobile')
    if (sbUserMobile) sbUserMobile.textContent = toFaDigits(user.mobile)
    var sbAvatar = $('#sidebar-avatar')
    if (sbAvatar) sbAvatar.textContent = name.trim().charAt(0) || 'ب'
    var sbRoleLabel = $('#sidebar-role-label')
    if (sbRoleLabel) sbRoleLabel.textContent = ROLE_LABELS[user.accountType] || user.roleLabel || 'کاربر بارینو'
    var sbLogoutBtn = $('#sidebar-logout-btn')
    if (sbLogoutBtn) sbLogoutBtn.addEventListener('click', performLogout)

    $$('[data-sidebar-item]').forEach(function (btn) {
      var itemKey = btn.getAttribute('data-sidebar-item')
      btn.hidden = allowedSidebarItems.indexOf(itemKey) === -1
    })

    var initialCollapsed = false
    try {
      initialCollapsed = window.localStorage.getItem('barino.ui.sidebarCollapsed') === '1'
    } catch (e) {
      initialCollapsed = false
    }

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
        newShopMobile: '',
        newShopAddress: '',
        pendingItemName: '',
        pendingItemQty: '10',
        selectedDriverId: '',
      },
      autoDispatchSuggestion: null,
      deliveryDraft: null,
    }

    var initialDists = visibleDistributions()
    if (initialDists.length) state.selectedDistId = initialDists[0].id
    var initialCheques = visibleCheques()
    if (initialCheques.length) state.selectedChequeId = initialCheques[0].id
    if (store.drivers && store.drivers.length) state.selectedDriverId = store.drivers[0].id
    var initialShops = visibleShops()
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
        clientProofId: 'cpod_' + stop.id + '_' + Date.now().toString(36),
        qtys: (stop.items || []).map(function (it) {
          return it.deliveredQty == null ? Number(it.plannedQty) : Number(it.deliveredQty)
        }),
        discrepancyReason: stop.discrepancyReason || '',
        discrepancyNote: stop.discrepancyNote || '',
        otpCode: stop.proof && stop.proof.otpVerified ? '123456' : '',
        otpVerified: Boolean(stop.proof && stop.proof.otpVerified),
        otpMessage: '',
        otpError: '',
        failedReason: '',
        showFailedBox: false,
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
      var stop = visibleDistributions().filter(function (d) {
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
      visibleDistributions().forEach(function (d) {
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

      visibleShops().forEach(function (s) {
        var hay = normalizeSearch([s.name, s.ownerName, s.mobile, s.address].join(' '))
        if (hay.indexOf(q) !== -1) {
          results.push({
            kind: 'SHOP',
            id: s.id,
            title: s.name,
            subtitle: (s.ownerName || 'مغازه‌دار') + ' · ' + (s.address || ''),
            typeLabel: 'مغازه',
          })
        }
      })

      visibleCheques().forEach(function (c) {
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
          } else if (kind === 'SHOP') {
            state.selectedShopId = id
            state.activeTab = 'shared-shops'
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

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        closeMobileDrawer()
        if (globalSearchResults && !globalSearchResults.hidden) {
          globalSearchResults.hidden = true
        }
      }
    })

    function renderHeroKpis() {
      var container = $('#hero-kpis')
      if (!container) return
      var dists = visibleDistributions()
      var cheques = visibleCheques()
      var items = []

      if (user.accountType === 'WHOLESALE_OWNER') {
        var todayCount = dists.filter(function (d) {
          return d.isToday && d.status !== 'CANCELLED'
        }).length
        var diffOrFail = dists.filter(function (d) {
          return d.status === 'DELIVERED_WITH_DISCREPANCY' || d.status === 'FAILED'
        }).length
        var actionCheques = cheques.filter(function (c) {
          return (
            c.status === 'IN_COLLECTION' ||
            c.status === 'BOUNCED' ||
            (c.daysUntilDue >= 0 && c.daysUntilDue <= 5 && c.status !== 'CLEARED')
          )
        }).length
        items = [
          { label: 'توزیع امروز', val: toFaDigits(todayCount) + ' مورد' },
          { label: 'اختلاف / ناموفق', val: toFaDigits(diffOrFail) + ' مورد' },
          { label: 'چک‌های نیازمند پیگیری', val: toFaDigits(actionCheques) + ' فقره' },
        ]
      } else if (user.accountType === 'DRIVER') {
        var openStops = dists.filter(function (d) {
          return (
            d.status !== 'DELIVERED' &&
            d.status !== 'DELIVERED_WITH_DISCREPANCY' &&
            d.status !== 'FAILED' &&
            d.status !== 'CANCELLED'
          )
        }).length
        var doneStops = dists.filter(function (d) {
          return d.status === 'DELIVERED' || d.status === 'DELIVERED_WITH_DISCREPANCY'
        }).length
        items = [
          { label: 'کل ایستگاه‌ها', val: toFaDigits(dists.length) },
          { label: 'باقی‌مانده مسیر', val: toFaDigits(openStops) },
          { label: 'تحویل‌ثبت‌شده', val: toFaDigits(doneStops) },
        ]
      } else {
        var incoming = dists.filter(function (d) {
          return (
            d.status !== 'DELIVERED' &&
            d.status !== 'DELIVERED_WITH_DISCREPANCY' &&
            d.status !== 'FAILED' &&
            d.status !== 'CANCELLED'
          )
        }).length
        var delivered = dists.filter(function (d) {
          return d.status === 'DELIVERED' || d.status === 'DELIVERED_WITH_DISCREPANCY'
        }).length
        var pendingCheques = cheques.filter(function (c) {
          return c.status !== 'CLEARED'
        }).length
        items = [
          { label: 'بارهای در راه', val: toFaDigits(incoming) },
          { label: 'تحویل‌شده', val: toFaDigits(delivered) },
          { label: 'چک‌های فعال', val: toFaDigits(pendingCheques) },
        ]
      }

      container.innerHTML = items
        .map(function (k) {
          return (
            '<div class="hero-kpi-item"><span>' +
            escapeHtml(k.label) +
            '</span><strong>' +
            escapeHtml(k.val) +
            '</strong></div>'
          )
        })
        .join('')
    }

    function syncSidebarIndicators() {
      var dists = visibleDistributions()
      var cheques = visibleCheques()
      var shops = visibleShops()

      var distBadge = $('#sidebar-badge-dist')
      if (distBadge) distBadge.textContent = toFaDigits(dists.length)

      var routeBadge = $('#sidebar-badge-route')
      if (routeBadge) {
        var routeCount =
          user.accountType === 'WHOLESALE_OWNER'
            ? (store.drivers || []).length
            : dists.filter(function (d) {
                return (
                  d.status !== 'DELIVERED' &&
                  d.status !== 'DELIVERED_WITH_DISCREPANCY' &&
                  d.status !== 'FAILED' &&
                  d.status !== 'CANCELLED'
                )
              }).length
        routeBadge.textContent = toFaDigits(routeCount)
      }

      var shopsBadge = $('#sidebar-badge-shops')
      if (shopsBadge) shopsBadge.textContent = toFaDigits(shops.length)

      var chequesBadge = $('#sidebar-badge-cheques')
      if (chequesBadge) chequesBadge.textContent = toFaDigits(cheques.length)

      var activeKey = state.activeSidebarKey || sidebarKeyForTab(state.activeTab)
      $$('[data-sidebar-item]').forEach(function (btn) {
        var itemKey = btn.getAttribute('data-sidebar-item')
        btn.hidden = allowedSidebarItems.indexOf(itemKey) === -1
        var isCurr = itemKey === activeKey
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
        crumbTitle.textContent = activeKey === 'overview' ? 'نمای کلی' : titleMap[state.activeTab] || 'داشبورد'
      }
    }

    function handleSidebarNavigation(key) {
      if (allowedSidebarItems.indexOf(key) === -1) return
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
        var visibleDists = visibleDistributions()
        if (user.accountType === 'DRIVER') {
          state.activeTab = 'driver-delivery'
          state.listFilter = 'ALL'
          var firstPending = visibleDists.filter(function (d) {
            return (
              d.status !== 'DELIVERED' &&
              d.status !== 'DELIVERED_WITH_DISCREPANCY' &&
              d.status !== 'FAILED' &&
              d.status !== 'CANCELLED'
            )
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

      var dists = visibleDistributions()
      var q = normalizeSearch(state.listSearch)
      var filtered = dists.filter(function (d) {
        if (state.listFilter === 'DISCREPANCY' && d.status !== 'DELIVERED_WITH_DISCREPANCY') return false
        if (state.listFilter !== 'ALL' && state.listFilter !== 'DISCREPANCY' && d.status !== state.listFilter) {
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
        var typedShopNorm = normalizeSearch(state.distDraft.shopName)
        var shopMatchedInStore = (store.shops || []).some(function (s) {
          return (
            normalizeSearch(s.name) === typedShopNorm ||
            (normalizeSearch(s.name).indexOf(typedShopNorm) !== -1 && typedShopNorm.length > 0)
          )
        })
        var shopOptionsHtml = (store.shops || [])
          .map(function (s) {
            var isPicked = normalizeSearch(s.name) === typedShopNorm
            return (
              '<button type="button" class="filter-pill' +
              (isPicked ? ' is-active' : '') +
              '" role="option" data-pick-shop="' +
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
          '</div>' +
          '<div class="form-grid" id="dist-new-shop-extra" style="margin-top:8px"' +
          (!shopMatchedInStore && typedShopNorm ? '' : ' hidden') +
          '>' +
          '<div><label class="field-label" for="dist-new-shop-mobile">موبایل مغازه جدید (اختیاری)</label>' +
          '<input id="dist-new-shop-mobile" class="field-control" type="text" inputmode="tel" dir="ltr" placeholder="0912..." value="' +
          escapeHtml(state.distDraft.newShopMobile || '') +
          '" /></div>' +
          '<div><label class="field-label" for="dist-new-shop-address">نشانی مغازه جدید (اختیاری)</label>' +
          '<input id="dist-new-shop-address" class="field-control" type="text" placeholder="خیابان، کوچه، پلاک…" value="' +
          escapeHtml(state.distDraft.newShopAddress || '') +
          '" /></div></div>' +
          '</div>' +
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
                statusBadgeHtml(d.status, null, d) +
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

      var newBtn = $('#btn-new-distribution', primaryEl)
      if (newBtn) {
        newBtn.addEventListener('click', function () {
          state.showNewDistForm = !state.showNewDistForm
          state.autoDispatchSuggestion = null
          renderOwnerDistributions()
          if (state.showNewDistForm && typeof refreshWorkspace === 'function') {
            refreshWorkspace({ updateDraftSelectsOnly: true })
          }
        })
      }

      var cancelBtn = $('#btn-cancel-new-dist', primaryEl)
      if (cancelBtn) {
        cancelBtn.addEventListener('click', function () {
          state.showNewDistForm = false
          state.draftItems = []
          state.distDraft = {
            shopName: '',
            newShopMobile: '',
            newShopAddress: '',
            pendingItemName: '',
            pendingItemQty: '10',
            selectedDriverId: '',
          }
          state.autoDispatchSuggestion = null
          renderOwnerDistributions()
        })
      }

      function syncNewShopExtraVisibility(value) {
        var norm = normalizeSearch(value)
        var extraEl = $('#dist-new-shop-extra', primaryEl)
        var matched =
          norm.length > 0 &&
          (store.shops || []).some(function (s) {
            return normalizeSearch(s.name).indexOf(norm) !== -1
          })
        if (extraEl) extraEl.hidden = !norm || matched
        $$('[data-pick-shop]', primaryEl).forEach(function (c) {
          c.classList.toggle('is-active', normalizeSearch(c.getAttribute('data-pick-shop') || '') === norm)
        })
      }

      var shopDraftInp = $('#dist-shop-input', primaryEl)
      if (shopDraftInp) {
        shopDraftInp.addEventListener('input', function () {
          state.distDraft.shopName = shopDraftInp.value
          syncNewShopExtraVisibility(shopDraftInp.value)
        })
      }
      var newShopMobInp = $('#dist-new-shop-mobile', primaryEl)
      if (newShopMobInp) {
        newShopMobInp.addEventListener('input', function () {
          state.distDraft.newShopMobile = newShopMobInp.value
        })
      }
      var newShopAddrInp = $('#dist-new-shop-address', primaryEl)
      if (newShopAddrInp) {
        newShopAddrInp.addEventListener('input', function () {
          state.distDraft.newShopAddress = newShopAddrInp.value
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
          syncNewShopExtraVisibility(picked)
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

          autoSuggestBtn.disabled = true
          apiRequest('/api/v1/dispatch/suggest')
            .then(function (resp) {
              if (resp.ok && resp.data.suggestion) {
                state.autoDispatchSuggestion = resp.data.suggestion
                state.distDraft.selectedDriverId = resp.data.suggestion.driver.id
              }
              renderOwnerDistributions()
            })
            .catch(function () {
              autoSuggestBtn.disabled = false
            })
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
              unitPrice: prodMatch ? prodMatch.unitPrice : 500000,
            })
          }

          if (!shopName || !items.length) {
            showNotice('error', 'تکمیل فرم لازم است', 'لطفاً مغازه‌دار و حداقل یک کالا با تعداد معتبر را وارد کنید.')
            return
          }

          var shopNorm = normalizeSearch(shopName)
          var shopObj =
            (store.shops || []).filter(function (s) {
              return normalizeSearch(s.name) === shopNorm
            })[0] ||
            (shopNorm.length >= 4
              ? (store.shops || []).filter(function (s) {
                  return normalizeSearch(s.name).indexOf(shopNorm) !== -1
                })[0]
              : null)

          var drvId = ($('#dist-driver-select', newDistForm).value || '').trim()
          var publishBtn = $('#btn-publish-dist', newDistForm)
          if (publishBtn) publishBtn.disabled = true

          apiRequest('/api/v1/distributions', {
            method: 'POST',
            body: JSON.stringify({
              shopId: shopObj ? shopObj.id : undefined,
              shopName: shopName,
              newShopMobile: normalizeMobile((($('#dist-new-shop-mobile', newDistForm) || {}).value) || state.distDraft.newShopMobile || ''),
              newShopAddress: ((($('#dist-new-shop-address', newDistForm) || {}).value) || state.distDraft.newShopAddress || '').trim(),
              items: items,
              driverId: drvId || undefined,
              dispatchMode: state.autoDispatchSuggestion ? 'AUTO_EXTENSIBLE' : 'MANUAL',
            }),
          })
            .then(function (resp) {
              if (!resp.ok || !resp.data.distribution) {
                if (publishBtn) publishBtn.disabled = false
                showNotice('error', 'خطا در انتشار سفارش', (resp.data && resp.data.message) || 'ثبت سفارش انجام نشد.')
                return
              }
              if (resp.data.shopCreated) {
                store.shops.push(resp.data.shopCreated)
              }
              var createdDist = resp.data.distribution
              upsertDistribution(createdDist)
              state.showNewDistForm = false
              state.draftItems = []
              state.distDraft = {
                shopName: '',
                newShopMobile: '',
                newShopAddress: '',
                pendingItemName: '',
                pendingItemQty: '10',
                selectedDriverId: '',
              }
              state.autoDispatchSuggestion = null
              state.selectedDistId = createdDist.id
              showNotice(
                'success',
                'لیست توزیع منتشر شد',
                'سفارش ' + createdDist.code + ' برای «' + createdDist.shopName + '» با موفقیت ثبت و منتشر شد.'
              )
              renderAll()
            })
            .catch(function () {
              if (publishBtn) publishBtn.disabled = false
              showNotice('error', 'خطای ارتباط', 'ارسال درخواست با مشکل مواجه شد.')
            })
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
      var dist = visibleDistributions().filter(function (d) {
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
        dist.status !== 'DELIVERED' &&
        dist.status !== 'DELIVERED_WITH_DISCREPANCY' &&
        dist.status !== 'FAILED' &&
        dist.status !== 'CANCELLED'
      var canCancel = dist.status === 'PENDING' || dist.status === 'ASSIGNED'
      var assignBlock = canReassign
        ? '<div class="detail-section"><h4>تخصیص راننده' +
          (canCancel ? ' و مدیریت سفارش' : '') +
          '</h4>' +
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
          (canCancel ? '<button type="button" class="btn btn--danger btn--sm" id="btn-cancel-dist">لغو سفارش</button>' : '') +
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
        statusBadgeHtml(dist.status, null, dist) +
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
          if (!drvId) {
            showNotice('error', 'راننده انتخاب نشده است', 'ابتدا یک راننده را انتخاب کنید.')
            return
          }
          assignBtn.disabled = true
          apiRequest('/api/v1/distributions/' + encodeURIComponent(dist.id) + '/assign', {
            method: 'POST',
            body: JSON.stringify({ driverId: drvId }),
          })
            .then(function (resp) {
              if (!resp.ok || !resp.data.distribution) {
                assignBtn.disabled = false
                showNotice('error', 'تخصیص انجام نشد', (resp.data && resp.data.message) || 'خطا در تخصیص راننده.')
                return
              }
              upsertDistribution(resp.data.distribution)
              showNotice(
                'success',
                'تخصیص انجام شد',
                'لیست ' + dist.code + ' به «' + resp.data.distribution.driverName + '» تخصیص داده شد.'
              )
              renderAll()
            })
            .catch(function () {
              assignBtn.disabled = false
            })
        })
      }

      var autoBtn = $('#btn-auto-assign-detail', detailEl)
      if (autoBtn) {
        autoBtn.addEventListener('click', function () {
          autoBtn.disabled = true
          apiRequest('/api/v1/distributions/' + encodeURIComponent(dist.id) + '/assign', {
            method: 'POST',
            body: JSON.stringify({ mode: 'AUTO_EXTENSIBLE' }),
          })
            .then(function (resp) {
              if (!resp.ok || !resp.data.distribution) {
                autoBtn.disabled = false
                showNotice('error', 'تخصیص خودکار انجام نشد', (resp.data && resp.data.message) || 'خطا در تخصیص خودکار.')
                return
              }
              upsertDistribution(resp.data.distribution)
              showNotice(
                'success',
                'تخصیص خودکار انجام شد',
                resp.data.distribution.driverName + ' انتخاب و تخصیص یافت.'
              )
              renderAll()
            })
            .catch(function () {
              autoBtn.disabled = false
            })
        })
      }

      var dlBtn = $('#btn-owner-download-receipt', detailEl)
      if (dlBtn) {
        dlBtn.addEventListener('click', function () {
          downloadReceiptFile(dist)
          showNotice('success', 'رسید آماده شد', 'فایل رسید تحویل ' + dist.code + ' دانلود شد.')
        })
      }

      var cancelDistBtn = $('#btn-cancel-dist', detailEl)
      if (cancelDistBtn) {
        cancelDistBtn.addEventListener('click', function () {
          cancelDistBtn.disabled = true
          apiRequest('/api/v1/distributions/' + encodeURIComponent(dist.id), { method: 'DELETE' })
            .then(function (resp) {
              if (!resp.ok || !resp.data.distribution) {
                cancelDistBtn.disabled = false
                showNotice('error', 'لغو سفارش انجام نشد', (resp.data && resp.data.message) || 'خطا در لغو سفارش.')
                return
              }
              upsertDistribution(resp.data.distribution)
              showNotice('info', 'سفارش لغو شد', 'لیست توزیع ' + dist.code + ' لغو و در تاریخچه ثبت شد.')
              renderAll()
            })
            .catch(function () {
              cancelDistBtn.disabled = false
            })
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

      if (
        !drivers.some(function (d) {
          return d.id === state.selectedDriverId
        }) &&
        drivers.length
      ) {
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
                var assignedStops = visibleDistributions().filter(function (d) {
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

      var driverStops = visibleDistributions().filter(function (d) {
        return d.driverId === drv.id
      })
      var unassigned = visibleDistributions().filter(function (d) {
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
                  statusBadgeHtml(st.status, null, st) +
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
          btn.disabled = true
          apiRequest('/api/v1/distributions/' + encodeURIComponent(distId) + '/assign', {
            method: 'POST',
            body: JSON.stringify({ driverId: drv.id }),
          })
            .then(function (resp) {
              if (!resp.ok || !resp.data.distribution) {
                btn.disabled = false
                showNotice('error', 'خطا در تخصیص', (resp.data && resp.data.message) || 'تخصیص انجام نشد.')
                return
              }
              upsertDistribution(resp.data.distribution)
              showNotice('success', 'تخصیص انجام شد', resp.data.distribution.code + ' به «' + drv.name + '» واگذار شد.')
              renderOwnerDrivers()
            })
            .catch(function () {
              btn.disabled = false
            })
        })
      })
    }

    /* -------------------------------------------------- OWNER: Cheques & Due */

    function renderOwnerCheques() {
      layoutEl.classList.remove('is-full')
      detailEl.hidden = false

      var q = normalizeSearch(state.chequeSearch)
      var cheques = visibleCheques().filter(function (c) {
        if (state.chequeFilter === 'DUE_SOON' && !(c.daysUntilDue >= 0 && c.daysUntilDue <= 5 && c.status !== 'CLEARED')) {
          return false
        }
        if (state.chequeFilter !== 'ALL' && state.chequeFilter !== 'DUE_SOON' && c.status !== state.chequeFilter) {
          return false
        }
        if (!q) return true
        return normalizeSearch([c.serial, c.bank, c.shopName, c.amount, c.dueDate].join(' ')).indexOf(q) !== -1
      })

      if (
        !cheques.some(function (c) {
          return c.id === state.selectedChequeId
        }) &&
        cheques.length
      ) {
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
          var bank = ($('#chq-bank', chqForm).value || '').trim() || 'بانک ملت'
          var amount = parseInt(toEnDigits($('#chq-amount', chqForm).value).replace(/\D/g, ''), 10) || 0
          var serial = toEnDigits($('#chq-serial', chqForm).value).trim()
          var dueDate = ($('#chq-due', chqForm).value || '').trim() || '۱۴۰۵/۰۹/۱۸'

          if (!serial || amount <= 0) {
            showNotice('error', 'اطلاعات چک ناقص است', 'سریال چک و مبلغ معتبر به ریال را وارد کنید.')
            return
          }

          var saveBtn = $('#btn-save-cheque', chqForm)
          if (saveBtn) saveBtn.disabled = true

          apiRequest('/api/v1/cheques', {
            method: 'POST',
            body: JSON.stringify({ shopId: shopId, bank: bank, amount: amount, serial: serial, dueDate: dueDate }),
          })
            .then(function (resp) {
              if (!resp.ok || !resp.data.cheque) {
                if (saveBtn) saveBtn.disabled = false
                showNotice('error', 'خطا در ثبت چک', (resp.data && resp.data.message) || 'ثبت چک انجام نشد.')
                return
              }
              upsertCheque(resp.data.cheque)
              state.showNewChequeForm = false
              state.selectedChequeId = resp.data.cheque.id
              showNotice('success', 'چک جدید ثبت شد', 'چک با سریال ' + toFaDigits(serial) + ' در سیستم ثبت شد.')
              renderAll()
            })
            .catch(function () {
              if (saveBtn) saveBtn.disabled = false
            })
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
      var chq = visibleCheques().filter(function (c) {
        return c.id === state.selectedChequeId
      })[0]
      if (!chq) {
        detailEl.innerHTML = '<div class="panel-card"><div class="empty-state"><span>یک چک را انتخاب کنید.</span></div></div>'
        return
      }

      var canTransition = chq.status !== 'CLEARED' && chq.status !== 'CANCELLED'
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
          remindBtn.disabled = true
          apiRequest('/api/v1/cheques/' + encodeURIComponent(chq.id) + '/reminders', { method: 'POST', body: '{}' })
            .then(function (resp) {
              if (!resp.ok || !resp.data.cheque) {
                remindBtn.disabled = false
                showNotice('error', 'خطا در ارسال یادآور', (resp.data && resp.data.message) || 'خطا رخ داد.')
                return
              }
              upsertCheque(resp.data.cheque)
              showNotice('success', 'یادآور ارسال شد', 'پیام یادآوری سررسید چک برای «' + chq.shopName + '» ثبت و ارسال شد.')
              renderOwnerChequeDetail()
            })
            .catch(function () {
              remindBtn.disabled = false
            })
        })
      }

      var collBtn = $('#btn-cheque-collection', detailEl)
      if (collBtn) {
        collBtn.addEventListener('click', function () {
          collBtn.disabled = true
          apiRequest('/api/v1/cheques/' + encodeURIComponent(chq.id), {
            method: 'PATCH',
            body: JSON.stringify({ status: 'IN_COLLECTION' }),
          })
            .then(function (resp) {
              if (!resp.ok || !resp.data.cheque) {
                collBtn.disabled = false
                return
              }
              upsertCheque(resp.data.cheque)
              showNotice('success', 'وضعیت چک به‌روزرسانی شد', 'چک در وضعیت «در جریان وصول» قرار گرفت.')
              renderOwnerCheques()
            })
            .catch(function () {
              collBtn.disabled = false
            })
        })
      }

      var clearBtn = $('#btn-cheque-clear', detailEl)
      if (clearBtn) {
        clearBtn.addEventListener('click', function () {
          clearBtn.disabled = true
          apiRequest('/api/v1/cheques/' + encodeURIComponent(chq.id), {
            method: 'PATCH',
            body: JSON.stringify({ status: 'CLEARED' }),
          })
            .then(function (resp) {
              if (!resp.ok || !resp.data.cheque) {
                clearBtn.disabled = false
                return
              }
              upsertCheque(resp.data.cheque)
              showNotice('success', 'چک پاس شد', 'چک سریال ' + toFaDigits(chq.serial) + ' با موفقیت پاس‌شدن ثبت گردید.')
              renderOwnerCheques()
            })
            .catch(function () {
              clearBtn.disabled = false
            })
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
          bounceBtn.disabled = true
          apiRequest('/api/v1/cheques/' + encodeURIComponent(chq.id), {
            method: 'PATCH',
            body: JSON.stringify({ status: 'BOUNCED', bouncedReason: reason }),
          })
            .then(function (resp) {
              if (!resp.ok || !resp.data.cheque) {
                bounceBtn.disabled = false
                showNotice('error', 'ثبت برگشت ناموفق', (resp.data && resp.data.message) || 'خطا رخ داد.')
                return
              }
              upsertCheque(resp.data.cheque)
              showNotice('error', 'برگشت چک ثبت شد', 'چک سریال ' + toFaDigits(chq.serial) + ' به‌عنوان برگشت‌خورده ثبت شد.')
              renderOwnerCheques()
            })
            .catch(function () {
              bounceBtn.disabled = false
            })
        })
      }
    }

    /* ------------------------------------------- DRIVER: Route & Delivery POD */

    function renderDriverWorkspace() {
      layoutEl.classList.remove('is-full')
      detailEl.hidden = false

      var dists = visibleDistributions()
      var q = normalizeSearch(state.listSearch)
      var awaitingCount = dists.filter(function (d) {
        return d.status === 'ASSIGNED' && !d.acceptedAtUtc
      }).length
      var filtered = dists.filter(function (d) {
        var isDone = d.status === 'DELIVERED' || d.status === 'DELIVERED_WITH_DISCREPANCY'
        var isClosed = isDone || d.status === 'FAILED' || d.status === 'CANCELLED'
        if (state.listFilter === 'AWAITING_ACCEPTANCE' && !(d.status === 'ASSIGNED' && !d.acceptedAtUtc)) return false
        if (state.listFilter === 'OPEN' && isClosed) return false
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
        (state.listFilter === 'AWAITING_ACCEPTANCE' ? ' is-active' : '') +
        '" data-drv-filter="AWAITING_ACCEPTANCE">در انتظار پذیرش' +
        (awaitingCount ? ' (' + toFaDigits(awaitingCount) + ')' : '') +
        '</button>' +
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
                  statusBadgeHtml(d.status, null, d) +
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
        var clientX = evt.clientX != null ? evt.clientX : evt.touches && evt.touches[0] ? evt.touches[0].clientX : 0
        var clientY = evt.clientY != null ? evt.clientY : evt.touches && evt.touches[0] ? evt.touches[0].clientY : 0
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

      if (activeSignatureCleanup) {
        activeSignatureCleanup()
        activeSignatureCleanup = null
      }

      var endEventTarget = window.PointerEvent ? 'pointerup' : 'mouseup'
      if (window.PointerEvent) {
        canvas.addEventListener('pointerdown', startDraw)
        canvas.addEventListener('pointermove', moveDraw)
        canvas.addEventListener('pointerup', endDraw)
        canvas.addEventListener('pointercancel', endDraw)
      } else {
        canvas.addEventListener('mousedown', startDraw)
        canvas.addEventListener('mousemove', moveDraw)
        canvas.addEventListener('touchstart', startDraw, { passive: false })
        canvas.addEventListener('touchmove', moveDraw, { passive: false })
        canvas.addEventListener('touchend', endDraw)
      }
      window.addEventListener(endEventTarget, endDraw)
      activeSignatureCleanup = function () {
        window.removeEventListener(endEventTarget, endDraw)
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
      if (activeSignatureCleanup) {
        activeSignatureCleanup()
        activeSignatureCleanup = null
      }

      if (!stop) {
        detailEl.innerHTML =
          '<div class="panel-card" data-testid="stop-detail-panel"><div class="empty-state"><span>یک سفارش از مسیر امروز انتخاب کنید.</span></div></div>'
        return
      }

      var draft = state.deliveryDraft
      var isDelivered = stop.status === 'DELIVERED' || stop.status === 'DELIVERED_WITH_DISCREPANCY'
      var isFailedOrCancelled = stop.status === 'FAILED' || stop.status === 'CANCELLED'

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
          statusBadgeHtml(stop.status, null, stop) +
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

      if (isFailedOrCancelled) {
        detailEl.innerHTML =
          '<div class="panel-card" data-testid="stop-detail-panel">' +
          '<div class="panel-head-row"><div><h3>' +
          escapeHtml(stop.shopName) +
          '</h3><p class="panel-sub">' +
          escapeHtml(stop.code + ' · ' + stop.shopAddress) +
          '</p></div>' +
          statusBadgeHtml(stop.status, null, stop) +
          '</div>' +
          '<div class="discrepancy-box"><strong>' +
          (stop.status === 'FAILED' ? 'تحویل ناموفق ثبت شده است' : 'این سفارش لغو شده است') +
          '</strong><span>' +
          escapeHtml(stop.discrepancyReason || stop.discrepancyNote || 'توضیحی ثبت نشده است.') +
          '</span></div>' +
          '<div class="detail-section"><h4>تاریخچه وضعیت</h4><ul class="timeline">' +
          (stop.timeline || [])
            .map(function (ev) {
              return '<li><span>' + escapeHtml(ev.label) + '</span><span>' + escapeHtml(ev.at) + '</span></li>'
            })
            .join('') +
          '</ul></div></div>'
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
            '</td><td><input type="text" inputmode="numeric" class="field-control qty-actual-input" data-actual-qty-idx="' +
            idx +
            '" aria-label="مقدار واقعی تحویل ' +
            escapeHtml(it.name) +
            '" value="' +
            escapeHtml(String(actual)) +
            '" /></td><td data-qty-diff-idx="' +
            idx +
            '">' +
            (diff === 0
              ? '<span style="color:var(--success)">۰</span>'
              : '<strong style="color:var(--danger)">' + toFaDigits(diff) + '</strong>') +
            '</td></tr>'
          )
        })
        .join('')

      var discrepancyInnerHtml =
        '<div class="discrepancy-box">' +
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

      var discrepancyWrapperHtml =
        '<div id="driver-discrepancy-wrapper"' +
        (hasAnyDiff ? '' : ' hidden') +
        '>' +
        discrepancyInnerHtml +
        '</div>'

      var awaitingAccept = stop.status === 'ASSIGNED' && !stop.acceptedAtUtc
      var acceptedPendingTransit = stop.status === 'ASSIGNED' && Boolean(stop.acceptedAtUtc)

      detailEl.innerHTML =
        '<div class="panel-card" data-testid="stop-detail-panel">' +
        '<div class="panel-head-row"><div><h3>' +
        escapeHtml(stop.shopName) +
        '</h3><p class="panel-sub">' +
        escapeHtml(stop.code + ' · ' + stop.shopAddress) +
        '</p></div>' +
        statusBadgeHtml(stop.status, null, stop) +
        '</div>' +
        '<div class="detail-section"><h4>۱. ثبت وضعیت مسیر و زمان</h4>' +
        (awaitingAccept
          ? '<p class="panel-sub" style="margin-bottom:8px">این بار در انتظار پذیرش شماست. پس از تأیید، «پذیرش بار» را بزنید و هنگام حرکت «در مسیر مغازه» را انتخاب کنید.</p>'
          : acceptedPendingTransit
            ? '<p class="panel-sub" style="color:var(--success);font-weight:700;margin-bottom:8px">بار پذیرفته شده است؛ هنگام حرکت به سمت مقصد دکمه «در مسیر مغازه» را بزنید.</p>'
            : '') +
        '<div class="action-row">' +
        (awaitingAccept
          ? '<button type="button" class="btn btn--primary btn--sm" id="btn-accept-shipment">پذیرش بار</button>'
          : '') +
        '<button type="button" class="btn btn--soft btn--sm" id="btn-mark-picked">ثبت بارگیری</button>' +
        '<button type="button" class="btn btn--soft btn--sm" id="btn-mark-enroute">در مسیر مغازه</button>' +
        '<button type="button" class="btn btn--warn btn--sm" id="btn-mark-delay">ثبت تأخیر</button>' +
        '<button type="button" class="btn btn--danger btn--sm" id="btn-toggle-failed-box">تحویل ناموفق</button>' +
        '</div>' +
        '<div id="driver-failed-box" class="discrepancy-box"' +
        (draft.showFailedBox ? '' : ' hidden') +
        '>' +
        '<strong>ثبت گزارش عدم تحویل</strong>' +
        '<label class="field-label" for="driver-failed-reason">علت عدم تحویل</label>' +
        '<input id="driver-failed-reason" class="field-control" type="text" placeholder="مثلاً تعطیل‌بودن مغازه یا عدم حضور مسئول" value="' +
        escapeHtml(draft.failedReason || '') +
        '" />' +
        '<div class="action-row"><button type="button" class="btn btn--danger btn--sm" id="btn-confirm-failed-delivery">ثبت نهایی تحویل ناموفق</button></div>' +
        '</div></div>' +
        '<div class="detail-section"><h4>۲. ثبت مقدار واقعی تحویل و اختلاف</h4>' +
        '<div class="table-scroll"><table class="item-table"><thead><tr><th>کالا</th><th>درخواستی</th><th>مقدار واقعی تحویل</th><th>اختلاف</th></tr></thead><tbody>' +
        qtyRows +
        '</tbody></table></div>' +
        discrepancyWrapperHtml +
        '</div>' +
        '<div class="detail-section"><h4>۳. عکس بار و عکس رسید</h4>' +
        '<div class="photo-grid">' +
        '<div class="photo-slot"><span class="field-label">عکس بار</span>' +
        '<div class="photo-upload-row">' +
        '<label for="cargo-photo-input" class="btn btn--soft btn--sm photo-upload-trigger">انتخاب تصویر بار</label>' +
        '<input id="cargo-photo-input" class="photo-file-input" type="file" accept="image/*" />' +
        '<span class="photo-file-status">' +
        (draft.cargoPhotoUrl ? 'تصویر پیوست شد' : 'فایلی انتخاب نشده') +
        '</span></div>' +
        (draft.cargoPhotoUrl
          ? '<img class="photo-thumb" src="' + escapeHtml(draft.cargoPhotoUrl) + '" alt="پیش‌نمایش عکس بار" />'
          : '') +
        '</div>' +
        '<div class="photo-slot"><span class="field-label">عکس رسید</span>' +
        '<div class="photo-upload-row">' +
        '<label for="receipt-photo-input" class="btn btn--soft btn--sm photo-upload-trigger">انتخاب تصویر رسید</label>' +
        '<input id="receipt-photo-input" class="photo-file-input" type="file" accept="image/*" />' +
        '<span class="photo-file-status">' +
        (draft.receiptPhotoUrl ? 'تصویر پیوست شد' : 'فایلی انتخاب نشده') +
        '</span></div>' +
        (draft.receiptPhotoUrl
          ? '<img class="photo-thumb" src="' + escapeHtml(draft.receiptPhotoUrl) + '" alt="پیش‌نمایش عکس رسید" />'
          : '') +
        '</div></div>' +
        '<button type="button" class="btn btn--soft btn--sm" id="btn-attach-sample-photos">ثبت تصویر نمونه بار و رسید</button>' +
        '</div>' +
        '<div class="detail-section"><h4>۴. تأیید کد OTP مغازه‌دار (کد نمایشی: ۱۲۳۴۵۶)</h4>' +
        '<div class="action-row">' +
        '<input id="driver-otp-input" class="field-control" style="max-width:170px;font-variant-numeric:tabular-nums" type="text" inputmode="numeric" maxlength="6" aria-label="کد تأیید مغازه‌دار" placeholder="123456" value="' +
        escapeHtml(draft.otpCode || '') +
        '" />' +
        '<button type="button" class="btn btn--soft btn--sm" id="btn-verify-driver-otp">تأیید کد</button>' +
        '</div>' +
        '<div id="driver-otp-feedback">' +
        (draft.otpError ? '<p class="field-error" id="driver-otp-error">' + escapeHtml(draft.otpError) + '</p>' : '') +
        (draft.otpVerified
          ? '<p class="panel-sub" style="color:var(--success);font-weight:700">کد مغازه‌دار با موفقیت تأیید شد.</p>'
          : '') +
        '</div>' +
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
        '</div>' +
        '<div class="detail-section"><h4>تاریخچه وضعیت</h4><ul class="timeline">' +
        (stop.timeline || [])
          .map(function (ev) {
            return '<li><span>' + escapeHtml(ev.label) + '</span><span>' + escapeHtml(ev.at) + '</span></li>'
          })
          .join('') +
        '</ul></div></div>'

      var acceptBtn = $('#btn-accept-shipment', detailEl)
      if (acceptBtn) {
        acceptBtn.addEventListener('click', function () {
          acceptBtn.disabled = true
          apiRequest('/api/v1/distributions/' + encodeURIComponent(stop.id) + '/accept', {
            method: 'POST',
            body: JSON.stringify({}),
          })
            .then(function (resp) {
              if (!resp.ok || !resp.data.distribution) {
                acceptBtn.disabled = false
                showNotice('error', 'پذیرش بار ناموفق بود', (resp.data && resp.data.message) || 'خطایی رخ داد.')
                return
              }
              upsertDistribution(resp.data.distribution)
              showNotice(
                'success',
                'بار پذیرفته شد',
                'سفارش ' + stop.code + ' توسط شما پذیرفته شد. هنگام حرکت به سمت مقصد دکمه «در مسیر مغازه» را بزنید.'
              )
              renderAll()
            })
            .catch(function () {
              acceptBtn.disabled = false
            })
        })
      }

      var pickedBtn = $('#btn-mark-picked', detailEl)
      if (pickedBtn) {
        pickedBtn.addEventListener('click', function () {
          pickedBtn.disabled = true
          apiRequest('/api/v1/distributions/' + encodeURIComponent(stop.id), {
            method: 'PATCH',
            body: JSON.stringify({ action: 'PICKED_UP' }),
          })
            .then(function (resp) {
              if (!resp.ok || !resp.data.distribution) {
                pickedBtn.disabled = false
                return
              }
              upsertDistribution(resp.data.distribution)
              showNotice('success', 'بارگیری ثبت شد', 'وضعیت سفارش ' + stop.code + ' به «بارگیری‌شده» تغییر یافت.')
              renderDriverWorkspace()
            })
            .catch(function () {
              pickedBtn.disabled = false
            })
        })
      }

      var enRouteBtn = $('#btn-mark-enroute', detailEl)
      if (enRouteBtn) {
        enRouteBtn.addEventListener('click', function () {
          enRouteBtn.disabled = true
          apiRequest('/api/v1/distributions/' + encodeURIComponent(stop.id), {
            method: 'PATCH',
            body: JSON.stringify({ action: 'EN_ROUTE' }),
          })
            .then(function (resp) {
              if (!resp.ok || !resp.data.distribution) {
                enRouteBtn.disabled = false
                return
              }
              upsertDistribution(resp.data.distribution)
              showNotice('success', 'وضعیت مسیر ثبت شد', 'مغازه‌دار وضعیت «در مسیر» را مشاهده می‌کند.')
              renderDriverWorkspace()
            })
            .catch(function () {
              enRouteBtn.disabled = false
            })
        })
      }

      var delayBtn = $('#btn-mark-delay', detailEl)
      if (delayBtn) {
        delayBtn.addEventListener('click', function () {
          delayBtn.disabled = true
          apiRequest('/api/v1/distributions/' + encodeURIComponent(stop.id), {
            method: 'PATCH',
            body: JSON.stringify({ action: 'DELAY' }),
          })
            .then(function (resp) {
              if (!resp.ok || !resp.data.distribution) {
                delayBtn.disabled = false
                return
              }
              upsertDistribution(resp.data.distribution)
              showNotice('info', 'تأخیر ثبت شد', 'زمان تأخیر در تاریخچه سفارش ' + stop.code + ' ثبت شد.')
              renderDriverStopDetail(resp.data.distribution)
            })
            .catch(function () {
              delayBtn.disabled = false
            })
        })
      }

      var toggleFailedBtn = $('#btn-toggle-failed-box', detailEl)
      if (toggleFailedBtn) {
        toggleFailedBtn.addEventListener('click', function () {
          draft.showFailedBox = !draft.showFailedBox
          var failedBox = $('#driver-failed-box', detailEl)
          if (failedBox) failedBox.hidden = !draft.showFailedBox
        })
      }

      var failedReasonInp = $('#driver-failed-reason', detailEl)
      if (failedReasonInp) {
        failedReasonInp.addEventListener('input', function () {
          draft.failedReason = failedReasonInp.value
        })
      }

      var confirmFailedBtn = $('#btn-confirm-failed-delivery', detailEl)
      if (confirmFailedBtn) {
        confirmFailedBtn.addEventListener('click', function () {
          var reason = ((failedReasonInp && failedReasonInp.value) || draft.failedReason || '').trim()
          if (!reason) {
            showNotice('error', 'علت عدم تحویل الزامی است', 'لطفاً علت عدم تحویل را وارد کنید.')
            if (failedReasonInp) failedReasonInp.focus()
            return
          }
          confirmFailedBtn.disabled = true
          apiRequest('/api/v1/distributions/' + encodeURIComponent(stop.id), {
            method: 'PATCH',
            body: JSON.stringify({ action: 'FAILED', failedReason: reason }),
          })
            .then(function (resp) {
              if (!resp.ok || !resp.data.distribution) {
                confirmFailedBtn.disabled = false
                return
              }
              upsertDistribution(resp.data.distribution)
              showNotice('error', 'تحویل ناموفق ثبت شد', 'گزارش عدم تحویل سفارش ' + stop.code + ' در سیستم ثبت شد.')
              renderDriverWorkspace()
            })
            .catch(function () {
              confirmFailedBtn.disabled = false
            })
        })
      }

      function updateQtyAndDiscrepancyInPlace(idx, rawValue) {
        var cleaned = toEnDigits(rawValue).trim()
        var val = cleaned === '' ? 0 : Math.max(0, parseInt(cleaned, 10) || 0)
        draft.qtys[idx] = val
        var planned = Number((stop.items[idx] && stop.items[idx].plannedQty) || 0)
        var diff = val - planned
        var diffCell = $('[data-qty-diff-idx="' + idx + '"]', detailEl)
        if (diffCell) {
          diffCell.innerHTML =
            diff === 0
              ? '<span style="color:var(--success)">۰</span>'
              : '<strong style="color:var(--danger)">' + toFaDigits(diff) + '</strong>'
        }
        var anyDiff = (stop.items || []).some(function (it, i) {
          return Number(draft.qtys[i]) !== Number(it.plannedQty)
        })
        var wrapper = $('#driver-discrepancy-wrapper', detailEl)
        if (wrapper) {
          wrapper.hidden = !anyDiff
        }
      }

      $$('[data-actual-qty-idx]', detailEl).forEach(function (inp) {
        inp.addEventListener('input', function () {
          var idx = Number(inp.getAttribute('data-actual-qty-idx'))
          updateQtyAndDiscrepancyInPlace(idx, inp.value)
        })
        inp.addEventListener('change', function () {
          var idx = Number(inp.getAttribute('data-actual-qty-idx'))
          updateQtyAndDiscrepancyInPlace(idx, inp.value)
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

      var otpInp = $('#driver-otp-input', detailEl)
      if (otpInp) {
        otpInp.addEventListener('input', function () {
          draft.otpCode = otpInp.value
        })
      }

      var verifyOtpBtn = $('#btn-verify-driver-otp', detailEl)
      if (verifyOtpBtn) {
        verifyOtpBtn.addEventListener('click', function () {
          var otpVal = toEnDigits(($('#driver-otp-input', detailEl) || {}).value || draft.otpCode || '').trim()
          draft.otpCode = otpVal
          verifyOtpBtn.disabled = true
          apiRequest('/api/v1/distributions/' + encodeURIComponent(stop.id) + '/verify-otp', {
            method: 'POST',
            body: JSON.stringify({ code: otpVal }),
          })
            .then(function (resp) {
              verifyOtpBtn.disabled = false
              var feedbackEl = $('#driver-otp-feedback', detailEl)
              if (!resp.ok || !resp.data.verified) {
                draft.otpVerified = false
                draft.otpError = (resp.data && resp.data.message) || 'کد تأیید درست نیست. کد نمایشی ۱۲۳۴۵۶ را وارد کنید.'
                if (feedbackEl) {
                  feedbackEl.innerHTML =
                    '<p class="field-error" id="driver-otp-error">' + escapeHtml(draft.otpError) + '</p>'
                } else {
                  renderDriverStopDetail(stop)
                }
                return
              }
              draft.otpVerified = true
              draft.otpError = ''
              if (feedbackEl) {
                feedbackEl.innerHTML =
                  '<p class="panel-sub" style="color:var(--success);font-weight:700">کد مغازه‌دار با موفقیت تأیید شد.</p>'
              } else {
                renderDriverStopDetail(stop)
              }
            })
            .catch(function () {
              verifyOtpBtn.disabled = false
            })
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

          var diffFound = stop.items.some(function (it, idx) {
            return Number(draft.qtys[idx]) !== Number(it.plannedQty)
          })
          if (diffFound && !draft.discrepancyReason) {
            showNotice('error', 'علت اختلاف را انتخاب کنید', 'مقدار تحویلی با مقدار درخواستی متفاوت است؛ علت اختلاف الزامی است.')
            return
          }

          completeBtn.disabled = true
          apiRequest('/api/v1/distributions/' + encodeURIComponent(stop.id) + '/proof', {
            method: 'POST',
            body: JSON.stringify({
              clientProofId: draft.clientProofId,
              otpCode: draft.otpCode,
              signerName: signer,
              signatureDataUrl: draft.signatureDataUrl,
              cargoPhotoDataUrl: draft.cargoPhotoUrl || makeSamplePhotoDataUrl('cargo', stop.code),
              receiptPhotoDataUrl: draft.receiptPhotoUrl || makeSamplePhotoDataUrl('receipt', stop.code),
              qtys: draft.qtys,
              discrepancyReason: diffFound ? draft.discrepancyReason : '',
              discrepancyNote: diffFound ? draft.discrepancyNote : '',
            }),
          })
            .then(function (resp) {
              if (!resp.ok || !resp.data.distribution) {
                completeBtn.disabled = false
                showNotice('error', 'خطا در ثبت تحویل', (resp.data && resp.data.message) || 'ثبت مدرک تحویل انجام نشد.')
                return
              }
              upsertDistribution(resp.data.distribution)
              showNotice('success', 'تحویل با موفقیت ثبت شد', 'رسید دیجیتال و امضای دستی برای ' + stop.code + ' قفل و ذخیره شد.')
              renderDriverWorkspace()
            })
            .catch(function () {
              completeBtn.disabled = false
            })
        })
      }
    }

    /* ------------------------------------------- SHOPKEEPER: Incoming & Cheques */

    function renderShopkeeperDeliveries() {
      layoutEl.classList.remove('is-full')
      detailEl.hidden = false

      var dists = visibleDistributions()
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
                  statusBadgeHtml(d.status, null, d) +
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
        statusBadgeHtml(dist.status, null, dist) +
        '</div>' +
        '<div class="table-scroll"><table class="item-table"><thead><tr><th>کالا</th><th>درخواستی</th><th>تحویلی واقعی</th><th>اختلاف</th></tr></thead><tbody>' +
        itemRows +
        '</tbody></table></div>' +
        (dist.discrepancyReason
          ? '<div class="discrepancy-box"><strong>اختلاف ثبت‌شده: ' +
            escapeHtml(dist.discrepancyReason) +
            '</strong><span>' +
            escapeHtml(dist.discrepancyNote || '') +
            '</span></div>'
          : '') +
        (dist.proof
          ? '<div class="detail-section"><h4>رسید تحویل، امضای دستی و عکس بار/رسید</h4>' +
            '<p class="panel-sub">امضاکننده: <strong>' +
            escapeHtml(dist.proof.signerName) +
            '</strong> · زمان: ' +
            escapeHtml(dist.proof.deliveredAt) +
            '</p>' +
            '<img class="signature-preview-img" src="' +
            escapeHtml(dist.proof.signatureDataUrl) +
            '" alt="امضای دستی تحویل" />' +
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
            (dist.proof.sealHash
              ? '<p class="panel-sub">مهر شواهد: <code>' + escapeHtml(dist.proof.sealHash) + '</code></p>'
              : '') +
            '<div class="action-row">' +
            '<button type="button" class="btn btn--primary btn--sm" id="btn-shopkeeper-download-receipt">دانلود رسید</button>' +
            '</div></div>'
          : '<div class="detail-section"><div class="auto-dispatch-box">' +
            '<strong>وضعیت لحظه‌ای: ' +
            escapeHtml(
              dist.status === 'EN_ROUTE'
                ? 'در مسیر مغازه (' + (dist.driverName || 'راننده') + ' در حال حرکت است)'
                : dist.status === 'PICKED_UP'
                  ? 'بارگیری‌شده در انبار توسط ' + (dist.driverName || 'راننده')
                  : dist.status === 'ASSIGNED' && dist.acceptedAtUtc
                    ? 'پذیرفته‌شده توسط راننده (' + (dist.driverName || 'راننده') + ')'
                    : dist.status === 'ASSIGNED'
                      ? 'ارجاع‌شده به راننده (' + (dist.driverName || 'راننده') + ' · در انتظار پذیرش)'
                      : 'در انتظار تخصیص راننده'
            ) +
            '</strong><br/>' +
            'کد تحویل (OTP) برای ارائه به راننده: <strong>۱۲۳۴۵۶</strong> — پس از تحویل و امضای دستی، رسید نهایی در همین صفحه قابل دانلود خواهد بود.' +
            '</div></div>') +
        '<div class="detail-section"><h4>ثبت یادداشت یا گزارش مغایرت مغازه‌دار</h4>' +
        '<div class="action-row" style="align-items:stretch">' +
        '<input id="shopkeeper-issue-note" class="field-control" style="flex:1;min-width:180px" type="text" placeholder="توضیح مغازه‌دار (مثلاً کسری ۲ کارتن یا درخواست پیگیری)" />' +
        '<button type="button" class="btn btn--soft btn--sm" id="btn-shopkeeper-report-issue">ثبت یادداشت / اختلاف مغازه‌دار</button>' +
        '</div></div>' +
        '<div class="detail-section"><h4>تاریخچه وضعیت</h4><ul class="timeline">' +
        (dist.timeline || [])
          .map(function (ev) {
            return '<li><span>' + escapeHtml(ev.label) + '</span><span>' + escapeHtml(ev.at) + '</span></li>'
          })
          .join('') +
        '</ul></div></div>'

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
          var noteInput = $('#shopkeeper-issue-note', detailEl)
          var noteText = (noteInput ? noteInput.value : '').trim()
          issueBtn.disabled = true
          apiRequest('/api/v1/distributions/' + encodeURIComponent(dist.id) + '/issues', {
            method: 'POST',
            body: JSON.stringify({ note: noteText }),
          })
            .then(function (resp) {
              if (!resp.ok || !resp.data.distribution) {
                issueBtn.disabled = false
                return
              }
              upsertDistribution(resp.data.distribution)
              showNotice('info', 'یادداشت ثبت شد', 'یادداشت مغازه‌دار برای سفارش ' + dist.code + ' در تاریخچه ثبت گردید.')
              renderShopkeeperDeliveries()
            })
            .catch(function () {
              issueBtn.disabled = false
            })
        })
      }
    }

    function renderShopkeeperCheques() {
      layoutEl.classList.remove('is-full')
      detailEl.hidden = false

      var cheques = visibleCheques()
      var q = normalizeSearch(state.chequeSearch)
      var filtered = cheques.filter(function (c) {
        if (!q) return true
        return normalizeSearch([c.serial, c.bank, c.wholesalerName, c.dueDate].join(' ')).indexOf(q) !== -1
      })

      if (
        !filtered.some(function (c) {
          return c.id === state.selectedChequeId
        }) &&
        filtered.length
      ) {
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
          confirmBtn.disabled = true
          apiRequest('/api/v1/cheques/' + encodeURIComponent(chq.id), {
            method: 'PATCH',
            body: JSON.stringify({ action: 'CONFIRM_HANDOVER' }),
          })
            .then(function (resp) {
              if (!resp.ok || !resp.data.cheque) {
                confirmBtn.disabled = false
                return
              }
              upsertCheque(resp.data.cheque)
              showNotice('success', 'تحویل چک تأیید شد', 'تأیید شما برای چک سریال ' + toFaDigits(chq.serial) + ' ثبت شد.')
              renderShopkeeperCheques()
            })
            .catch(function () {
              confirmBtn.disabled = false
            })
        })
      }
    }

    /* -------------------------------------------------- SHARED: Daily/Monthly */

    function renderReports() {
      layoutEl.classList.add('is-full')
      detailEl.hidden = true

      var dists = visibleDistributions()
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

      var cheques = visibleCheques()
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
            statusBadgeHtml(d.status, null, d) +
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
          triggerDownload(
            'barino-report-' + state.reportPeriod.toLowerCase() + '.csv',
            '\uFEFF' + lines.join('\n'),
            'text/csv;charset=utf-8'
          )
          showNotice('success', 'فایل گزارش ذخیره شد', 'گزارش با فرمت CSV آماده و دانلود شد.')
        })
      }
    }

    function downloadReceiptFile(dist) {
      var stats = computeDiscrepancyStats(dist)
      var itemRowsHtml = (dist.items || [])
        .map(function (it) {
          var delivered = it.deliveredQty == null ? it.plannedQty : it.deliveredQty
          var diff = Number(delivered) - Number(it.plannedQty)
          return (
            '<tr><td style="padding:8px;border:1px solid #d7e2dd">' +
            escapeHtml(it.name) +
            '</td><td style="padding:8px;border:1px solid #d7e2dd">' +
            toFaDigits(it.plannedQty) +
            ' ' +
            escapeHtml(it.unit || '') +
            '</td><td style="padding:8px;border:1px solid #d7e2dd">' +
            toFaDigits(delivered) +
            ' ' +
            escapeHtml(it.unit || '') +
            '</td><td style="padding:8px;border:1px solid #d7e2dd">' +
            (diff === 0 ? 'بدون اختلاف' : toFaDigits(diff)) +
            '</td></tr>'
          )
        })
        .join('')

      var html =
        '<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"/><title>رسید ' +
        escapeHtml(dist.code) +
        '</title></head><body style="font-family:Tahoma,sans-serif;padding:24px;line-height:1.9;color:#10201d">' +
        '<h1>رسید دیجیتال تحویل کالا — بارینو</h1>' +
        '<p><strong>کد توزیع:</strong> ' +
        escapeHtml(dist.code) +
        ' | <strong>عمده‌فروشی:</strong> ' +
        escapeHtml(dist.wholesalerName) +
        '</p>' +
        '<p><strong>مغازه:</strong> ' +
        escapeHtml(dist.shopName) +
        ' (' +
        escapeHtml(dist.shopAddress || '') +
        ') | <strong>راننده:</strong> ' +
        escapeHtml(dist.driverName || '—') +
        '</p>' +
        '<p><strong>زمان تحویل:</strong> ' +
        escapeHtml((dist.proof && dist.proof.deliveredAt) || dist.dateJalali) +
        ' | <strong>تحویل‌گیرنده:</strong> ' +
        escapeHtml((dist.proof && dist.proof.signerName) || '—') +
        ' | <strong>مهر شواهد:</strong> <code>' +
        escapeHtml((dist.proof && dist.proof.sealHash) || '—') +
        '</code></p>' +
        '<table style="width:100%;border-collapse:collapse;margin:14px 0">' +
        '<thead><tr style="background:#eef6f3"><th style="padding:8px;border:1px solid #d7e2dd;text-align:right">کالا</th><th style="padding:8px;border:1px solid #d7e2dd;text-align:right">درخواستی</th><th style="padding:8px;border:1px solid #d7e2dd;text-align:right">تحویلی واقعی</th><th style="padding:8px;border:1px solid #d7e2dd;text-align:right">اختلاف</th></tr></thead>' +
        '<tbody>' +
        itemRowsHtml +
        '</tbody></table>' +
        '<p><strong>جمع درخواستی:</strong> ' +
        toFaDigits(stats.plannedTotal) +
        ' | <strong>جمع تحویلی:</strong> ' +
        toFaDigits(stats.deliveredTotal) +
        '</p>' +
        (dist.discrepancyReason
          ? '<p style="padding:10px;background:#fff7e6;border:1px solid #f2cf94;border-radius:6px"><strong>علت اختلاف:</strong> ' +
            escapeHtml(dist.discrepancyReason) +
            (dist.discrepancyNote ? ' — ' + escapeHtml(dist.discrepancyNote) : '') +
            '</p>'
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

      var shops = visibleShops()
      var q = normalizeSearch(state.shopSearch)
      var filtered = shops.filter(function (s) {
        if (!q) return true
        return normalizeSearch([s.name, s.ownerName, s.mobile, s.address].join(' ')).indexOf(q) !== -1
      })

      if (
        !filtered.some(function (s) {
          return s.id === state.selectedShopId
        }) &&
        filtered.length
      ) {
        state.selectedShopId = filtered[0].id
      }

      var allDists = visibleDistributions()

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
                  statusBadgeHtml(st.status, null, st) +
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
      renderHeroKpis()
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

    function hasUnsavedDriverWork() {
      if (user.accountType !== 'DRIVER' || !state.deliveryDraft) return false
      var d = state.deliveryDraft
      if ((d.strokes && d.strokes.length) || d.cargoPhotoUrl || d.receiptPhotoUrl || d.otpCode || d.showFailedBox) {
        return true
      }
      var stop = visibleDistributions().filter(function (item) {
        return item.id === d.stopId
      })[0]
      if (!stop) return false
      return (stop.items || []).some(function (it, idx) {
        var baseline = it.deliveredQty == null ? Number(it.plannedQty) : Number(it.deliveredQty)
        return Number(d.qtys && d.qtys[idx]) !== baseline
      })
    }

    function isSafeToRerenderWorkspace() {
      if (state.showNewDistForm || state.showNewChequeForm) return false
      if (hasUnsavedDriverWork()) return false
      var activeEl = document.activeElement
      if (
        activeEl &&
        activeEl.closest &&
        activeEl.closest('#workspace-panel') &&
        /^(INPUT|TEXTAREA|SELECT)$/i.test(activeEl.tagName)
      ) {
        return false
      }
      return true
    }

    var syncInFlight = false
    function refreshWorkspace(opts) {
      if (syncInFlight || document.hidden) return
      opts = opts || {}
      syncInFlight = true
      apiRequest('/api/v1/workspace')
        .then(function (resp) {
          syncInFlight = false
          if (!resp.ok || !resp.data || !resp.data.user) return
          store.shops = resp.data.shops || []
          store.products = resp.data.products || []
          store.drivers = resp.data.drivers || []
          store.distributions = (resp.data.distributions || []).map(normalizeDistributionUrls)
          store.cheques = resp.data.cheques || []

          if (opts.updateDraftSelectsOnly && state.showNewDistForm) {
            var drvSel = $('#dist-driver-select', primaryEl)
            if (drvSel && document.activeElement !== drvSel) {
              var currentVal = drvSel.value || state.distDraft.selectedDriverId || ''
              drvSel.innerHTML =
                '<option value="">انتخاب راننده (یا تخصیص بعدی)</option>' +
                (store.drivers || [])
                  .map(function (drv) {
                    return (
                      '<option value="' +
                      escapeHtml(drv.id) +
                      '"' +
                      (currentVal === drv.id ? ' selected' : '') +
                      '>' +
                      escapeHtml(drv.name + ' (' + drv.vehicle + ')') +
                      '</option>'
                    )
                  })
                  .join('')
            }
            var shopListEl = $('[aria-label="فهرست مغازه‌داران"]', primaryEl)
            if (shopListEl) {
              var typedNorm = normalizeSearch(state.distDraft.shopName)
              shopListEl.innerHTML = (store.shops || [])
                .map(function (s) {
                  var isPicked = normalizeSearch(s.name) === typedNorm
                  return (
                    '<button type="button" class="filter-pill' +
                    (isPicked ? ' is-active' : '') +
                    '" role="option" data-pick-shop="' +
                    escapeHtml(s.name) +
                    '">' +
                    escapeHtml(s.name) +
                    '</button>'
                  )
                })
                .join('')
              $$('[data-pick-shop]', shopListEl).forEach(function (chip) {
                chip.addEventListener('click', function () {
                  var picked = chip.getAttribute('data-pick-shop') || ''
                  state.distDraft.shopName = picked
                  var shopInput = $('#dist-shop-input', primaryEl)
                  if (shopInput) shopInput.value = picked
                  var extraEl = $('#dist-new-shop-extra', primaryEl)
                  if (extraEl) extraEl.hidden = true
                  $$('[data-pick-shop]', shopListEl).forEach(function (c) {
                    c.classList.toggle(
                      'is-active',
                      normalizeSearch(c.getAttribute('data-pick-shop') || '') === normalizeSearch(picked)
                    )
                  })
                })
              })
            }
            return
          }

          if (isSafeToRerenderWorkspace()) {
            renderAll()
          } else {
            renderHeroKpis()
            syncSidebarIndicators()
          }
        })
        .catch(function () {
          syncInFlight = false
        })
    }

    window.addEventListener('focus', function () {
      refreshWorkspace()
    })
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) refreshWorkspace()
    })
    window.setInterval(function () {
      refreshWorkspace()
    }, 10000)

    renderAll()
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDashboard)
  } else {
    initDashboard()
  }
})()
