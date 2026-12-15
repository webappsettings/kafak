// Versioned caches are managed by sw.js; preserve current assets for fast reloads.

// 🔥 SMOOTH LAZY LOAD CSS ANIMATION
if (!$('#lazy-load-css').length) {
    $('<style id="lazy-load-css">').html(`
        .card-lazy-enter {
            animation: fadeInUp 0.5s cubic-bezier(0.4, 0, 0.2, 1) forwards;
            opacity: 0;
            transform: translateY(30px);
        }
        @keyframes fadeInUp {
            to { opacity: 1; transform: translateY(0); }
        }
        .lazy-loader-box {
            background: transparent !important;
            border: none !important;
            box-shadow: none !important;
        }
    `).appendTo('head');
}

const scriptURL = "https://script.google.com/macros/s/AKfycbxVp0SErrllaT8E3E2dQyeNe0V2hFaIvA5Sz-RdjiMxb9HclcKqmNsRmcBwNNnPPPNBQw/exec";
// Activated only by the coordinated backend cutover configuration.
const businessCourierSettings = window.KAFAK_BACKEND === 'business'
    ? new window.KafakBusinessCourierSettings(new window.KafakBusinessApi()) : null;

const businessApi = window.KAFAK_BACKEND === 'business' ? new window.KafakBusinessApi() : null;
const businessCommands = businessApi ? new window.KafakBusinessAdminCommands(businessApi, localStorage) : null;
const adminTransport = new window.KafakBusinessAdminTransport(businessApi, businessCommands, (...args)=>fetch(...args));
const adminServiceFetch = (...args)=>adminTransport.fetch(...args);
let businessInventoryRequest=null;
async function loadBusinessInventoryUsage(){
    if(!businessInventoryRequest)businessInventoryRequest=businessApi.request('/admin/inventory-usage').then(result=>(window.businessInventoryUsage=result)).finally(()=>{businessInventoryRequest=null;});
    const usage=await businessInventoryRequest;
    const start=window.globalInventoryDB?.sticker?.start;
    return window.addressPrintStock?.preview(usage,typeof allOrders!=='undefined'?allOrders:[],JSON.parse(localStorage.getItem('pendingUpdates')||'[]'),start?new Date(start).getTime():0)||usage;
}
let businessHistoryGroups=[], businessHistoryNext=null, businessHistoryLoading=false, businessFetchSerial=0;
async function restoreBusinessSession() {
    if (!businessApi) return;
    try {
        const user = await businessApi.me();
        localStorage.setItem('kafakAdmin', 'true');
        localStorage.setItem('kafakAdminUser', user.username);
        localStorage.setItem('kafakAdminRole', user.role);
    } catch (error) {
        localStorage.removeItem('kafakAdmin');
        localStorage.removeItem('kafakAdminUser');
        localStorage.removeItem('kafakAdminRole');
        localStorage.removeItem('allOrdersCache');
        if (error.status !== 401) document.getElementById('loginMsg').innerText = error.message;
    }
}

// Beep Sound for Scanner
const beepSound = new Audio("data:audio/wav;base64,UklGRl9vT1BXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YV9vT1GAg4SFhoeIiYqLjI2Oj5CRkpOUlZaXmJmam5ydnp+goaKjpKWmp6ipqqusra6vsLGys7S1tre4ubq7vL2+v8DBwsPExcbHyMnKy8zNzs/Q0dLT1NXW19jZ2tvc3d7f4OHi4+Tl5ufo6err7O3u7/Dx8vP09fb3+Pn6+/z9/v8AAgEBAgMDBAUGBwgJCgsMDQ4PEBESExQVFhcYGRobHB0eHyAhIiMkJSYnKCkqKywtLi8wMTIzNDU2Nzg5Ojs8PT4/QEFCQ0RFRkdISUpLTE1OT1BRUlNUVVZXWFlaW1xdXl9gYWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXp7fH1+f4CBgoOEhYaHiImKi4yNjo+QkZKTlJWWl5iZmpucnZ6foKGio6SlpqeoqaqrrK2ur7CxsrO0tba3uLm6u7y9vr/AwcLDxMXGx8jJysvMzc7P0NHS09TV1tfY2drb3N3e3+Dh4uPk5ebn6Onq6+zt7u/w8fLz9PX29/j5+vv8/f7/AAEBAgMDBAUGBwgJCgsMDQ4PEBESExQVFhcYGRobHB0eHyAhIiMkJSYnKCkqKywtLi8wMTIzNDU2Nzg5Ojs8PT4/QEFCQ0RFRkdISUpLTE1OT1BRUlNUVVZXWFlaW1xdXl9gYWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXp7fH1+f4CBgoOEhYaHiImKi4yNjo+QkZKTlJWWl5iZmpucnZ6foKGio6SlpqeoqaqrrK2ur7CxsrO0tba3uLm6u7y9vr/AwcLDxMXGx8jJysvMzc7P0NHS09TV1tfY2drb3N3e3+Dh4uPk5ebn6Onq6+zt7u/w8fLz9PX29/j5+vv8/f7/");
let isScanProcessing = false;
let currentSortDir = 'desc';
let showAllTracking = false;

// 🔥 SMART SEARCH (Debouncing - ടൈപ്പിംഗ് ഫാസ്റ്റ് ആക്കാൻ)
let searchTimeout;

window.handleSmartSearch = function (value) {
    // ആരെങ്കിലും വേഗത്തിൽ ടൈപ്പ് ചെയ്തുകൊണ്ടിരിക്കുകയാണെങ്കിൽ പഴയ സെർച്ച് ക്യാൻസൽ ചെയ്യുന്നു
    clearTimeout(searchTimeout);

    // 400 മില്ലിസെക്കൻഡ് (0.4 സെക്കൻഡ്) കാത്തിരുന്ന ശേഷം മാത്രം യഥാർത്ഥ സെർച്ച് നടത്തുന്നു
    searchTimeout = setTimeout(() => {
        // filterOrders എന്നത് നിങ്ങളുടെ നിലവിലെ യഥാർത്ഥ സെർച്ച് ഫംഗ്ഷൻ ആണ്
        filterOrders(value);
    }, 400);
};

// 🔥 NEW: Global Set for Active Products (Default: Vanthen only)
window.activeProducts = new Set(businessApi ? [] : ['Vanthen']);
const defaultProductName=()=>businessApi ? window.businessDefaultProduct || '' : 'Vanthen';

// 🔥 NEW: ഫിൽറ്ററുകൾ വരയ്ക്കാനും ക്ലിക്ക് ചെയ്യുമ്പോൾ അപ്ഡേറ്റ് ചെയ്യാനുമുള്ള ഫംഗ്ഷൻ
window.renderProductFilters = function () {
    if (typeof allOrders === 'undefined' || allOrders.length === 0) return;

    // ഷീറ്റിൽ നിന്നും ലഭ്യമായ എല്ലാ പ്രൊഡക്റ്റുകളും ഡൈനാമിക് ആയി കണ്ടെത്തുന്നു
    let productSet = new Set();
    if(businessApi)(window.businessProductNames||[]).forEach(name=>productSet.add(name));else productSet.add('Vanthen'); // എപ്പോഴും ഇത് ആദ്യം വരാൻ

    allOrders.forEach(o => {
        let pName = o.product || o.Product || defaultProductName();
        productSet.add(pName.trim());
    });

    let html = `<div class="d-flex align-items-center flex-wrap gap-2 px-3 py-2 bg-white border-bottom shadow-sm sticky-top" style="top: 65px; z-index: 999;" id="global-product-filters">
        <span class="text-muted fw-bold small me-1" style="font-size: 11px;"><i class="fas fa-filter"></i> VIEW:</span>`;

    productSet.forEach(prod => {
        let isChecked = window.activeProducts.has(prod) ? 'checked' : '';
        let badgeColor = prod === 'Cheruthen' ? 'warning' : 'primary';

        html += `
        <div class="form-check form-switch m-0 d-flex align-items-center bg-light border px-2 py-1 rounded-pill shadow-sm" style="cursor:pointer;" onclick="toggleProductFilter(event, '${prod}', this)">
            <input class="form-check-input mt-0 ms-0 me-2" type="checkbox" value="${prod}" ${isChecked} style="cursor:pointer; pointer-events:none;">
            <label class="form-check-label fw-bold text-dark mb-0" style="font-size: 11px; pointer-events:none;">${prod}</label>
        </div>`;
    });

    html += `</div>`;

    // ഇത് ഹെഡറിനും (drawer-header) ടാബുകൾക്കും ഇടയിൽ കൊടുക്കുന്നു
    $('#global-product-filters').remove(); // പഴയത് ഉണ്ടെങ്കിൽ കളയാൻ
    $(html).insertAfter('.drawer-header');
};

// ചെക്ക് ബോക്സ് ക്ലിക്ക് ചെയ്യുമ്പോൾ പ്രവർത്തിക്കുന്ന ഫംഗ്ഷൻ
window.toggleProductFilter = function (e, product, el) {
    e.stopPropagation();
    let checkbox = $(el).find('input[type="checkbox"]');
    let isChecked = checkbox.prop('checked');

    // ടോഗിൾ ചെയ്യുന്നു
    if (isChecked) {
        window.activeProducts.delete(product);
        checkbox.prop('checked', false);
    } else {
        window.activeProducts.add(product);
        checkbox.prop('checked', true);
    }

    // 🔥 ഡാഷ്‌ബോർഡ് ലൈവ് ആയി റീലോഡ് ചെയ്യുന്നു
    if ($('#dashboard-drawer').hasClass('open')) {
        if (businessApi) fetchDashboardDataBg();
        else renderDashboard(); // എല്ലാ കാൽക്കുലേഷൻ ഫംഗ്ഷനുകളും ഇതിനകത്തുണ്ട്
    }
};

// 🔥 GLOBAL: Contact Selection Memory
let contactMem = JSON.parse(localStorage.getItem('contactMem') || "{}");
const globalBaseCost = 330;
let availableProviders = [];

window.saveContactSelection = function (oid, val) {
    contactMem[oid] = val; // സേവ് ചെയ്യുന്നു
    localStorage.setItem('contactMem', JSON.stringify(contactMem));
}

let globalAudioCtx = null;
function playBeep() {
    try {
        if (!globalAudioCtx) {
            globalAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
        }
        if (globalAudioCtx.state === 'suspended') {
            globalAudioCtx.resume();
        }
        let osc = globalAudioCtx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(1200, globalAudioCtx.currentTime);
        osc.connect(globalAudioCtx.destination);
        osc.start();

        // 🔥 FIX: JS Thread Block aayalum sound krithyam 50ms-il nirkkum!
        osc.stop(globalAudioCtx.currentTime + 0.05);
    } catch (e) {
        console.log("Audio Error:", e);
    }
}

// 🔥 ADMIN META HELPER (Updated: Ignores old tags on new returning customer orders)
function getMetaStatus(metaStr, status = '') {
    metaStr = String(metaStr || '');
    // Pending അല്ലെങ്കിൽ Sent ആണെങ്കിൽ പഴയ പ്രിന്റ് ടാഗുകൾ എടുക്കില്ല
    let isEarly = status === 'Pending' || status === 'Sent';

    let contact = 'whatsapp';
    if (metaStr.includes('G')) contact = 'paid';
    else if (metaStr.includes('M')) contact = 'phone';
    else if (metaStr.includes('A')) contact = 'alt';

    return {
        contact: contact,
        isPrinted: isEarly ? false : metaStr.includes('P'),
        isTracked: isEarly ? false : metaStr.includes('T'),
        isResend: metaStr.includes('R')
    };
}


// 🔥 UPDATED: ADMIN META UPDATE (Saves Old State for Undo)
function updateAdminMeta(oid, type, value) {
    let order = allOrders.find(o => o.orderid === oid);
    if (!order) return;

    let currentMeta = String(order.adminMeta || '');
    let newMeta = currentMeta;

    if (type === 'contact') {
        newMeta = newMeta.replace(/[MWAG]/g, '');
        newMeta += value;
    } else if (type === 'printed') {
        if (!newMeta.includes('P')) newMeta += 'P';
    } else if (type === 'unprint') {
        newMeta = newMeta.replace(/P/g, ''); // 🔥 Revert P (Unprint)
    } else if (type === 'tracked') {
        if (!newMeta.includes('T')) newMeta += 'T';
    } else if (type === 'tracked_revert') {
        newMeta = newMeta.replace(/T/g, ''); // 🔥 Revert T (Remove from Tracked)
    } else if (type === 'resend') {
        if (!newMeta.includes('R')) newMeta += 'R';
        newMeta = newMeta.replace(/P/g, '');
    } else if (type === 'resend_history') {
        newMeta = newMeta.split('|')[0] + 'R' + value; // നിലവിലെ ഡാറ്റയ്ക്കൊപ്പം ഹിസ്റ്ററി ചേർക്കുന്നു
        newMeta = newMeta.replace(/P/g, ''); // Unprint ആക്കുന്നു
    }

    let pendingUpdates = JSON.parse(localStorage.getItem('pendingUpdates') || "[]");
    let existingIndex = pendingUpdates.findIndex(u => u.oid === oid && u.action === 'meta' && u.meta !== undefined);

    let trueOldMeta = (existingIndex > -1 && pendingUpdates[existingIndex].oldMeta !== undefined) ? pendingUpdates[existingIndex].oldMeta : currentMeta;

    // Save Locally
    order.adminMeta = newMeta;
    localStorage.setItem('allOrdersCache', JSON.stringify(allOrders));

    // 🔥 FIX: String comparison issue (eg: "" vs "W" both means WhatsApp)
    let getContactCode = (m) => {
        if (m.includes('G')) return 'G';
        if (m.includes('A')) return 'A';
        if (m.includes('M')) return 'M';
        return 'W'; // Default is WhatsApp
    };

    let oldContact = getContactCode(trueOldMeta);
    let newContact = getContactCode(newMeta);
    let oldFlags = trueOldMeta.replace(/[MWAG]/g, '');
    let newFlags = newMeta.replace(/[MWAG]/g, '');

    // രണ്ടും ഫലത്തിൽ ഒരേ കോൺടാക്റ്റ് ആണോ എന്ന് ചെക്ക് ചെയ്യുന്നു
    let isEffectivelySame = (oldContact === newContact) && (oldFlags === newFlags);

    if (isEffectivelySame) {
        if (existingIndex > -1) {
            delete pendingUpdates[existingIndex].meta;
            delete pendingUpdates[existingIndex].oldMeta;
            if (pendingUpdates[existingIndex].provider === undefined) {
                pendingUpdates.splice(existingIndex, 1);
            }
        }
    } else {
        if (existingIndex > -1) {
            pendingUpdates[existingIndex].meta = newMeta;
        } else {
            let provOnlyIndex = pendingUpdates.findIndex(u => u.oid === oid && u.action === 'meta');
            if (provOnlyIndex > -1) {
                pendingUpdates[provOnlyIndex].meta = newMeta;
                pendingUpdates[provOnlyIndex].oldMeta = trueOldMeta;
            } else {
                pendingUpdates.push({
                    oid: oid, action: 'meta', meta: newMeta, oldMeta: trueOldMeta, status: order.Status, time: new Date().getTime()
                });
            }
        }
    }

    localStorage.setItem('pendingUpdates', JSON.stringify(pendingUpdates));
    updateSyncButtonUI();

    if (type !== 'contact') {
        filterOrders(false);
    }

    let msg = type === 'unprint' ? 'Moved to Unprinted Tab!' : 'Saved!';
    Swal.fire({ toast: true, position: 'top-end', showConfirmButton: false, timer: 1000, icon: 'success', title: msg });
}


// 🔴 1. SAFE STORAGE CHECK
function isStorageAvailable() {
    try {
        localStorage.setItem('test', 'test');
        localStorage.removeItem('test');
        return true;
    } catch (e) { return false; }
}

// 🔴 2. LOGIN FUNCTION
window.attemptLogin = async function () {
    if (!isStorageAvailable()) {
        alert("Storage error. Please disable Private Mode.");
        return;
    }
    const user = document.getElementById('adminUser').value.trim(); // Trim spaces
    const pass = document.getElementById('adminPass').value;
    if (businessApi) {
        try {
            await businessApi.login(user, pass);
            if (businessApi) await restoreBusinessSession();
            if (localStorage.getItem('kafakAdmin') !== 'true') throw new Error('Sign in could not be confirmed. Please retry.');
            document.getElementById('adminPass').value = '';
            document.getElementById('loginMsg').innerText = '';
            showDashboard();
        } catch (error) { document.getElementById('loginMsg').innerText = error.message; }
        return;
    }


    // 🔥 Master Admin & Regular Admin Check
    // Master: master / kafak123
    // Admin: admin / kafak123

    if ((user === "admin" || user === "master") && pass === "kafak123") {
        try {
            localStorage.setItem('kafakAdmin', 'true');
            localStorage.setItem('kafakAdminUser', user); // 🔥 Username സേവ് ചെയ്യുന്നു
            showDashboard();
        } catch (e) { alert("Login Failed: Storage Error"); }
    } else {
        document.getElementById('loginMsg').innerText = "❌ തെറ്റായ വിവരങ്ങൾ!";
    }
};

// 🔴 3. LOGOUT FUNCTION
window.logoutAdmin = function () {
    const pendingKeys = ['pendingUpdates', 'pendingExpenses', 'pendingPostalTrackers', 'offlineRevertTrackers'];
    try {
        if (window.kafakSyncInProgress || pendingKeys.some(key => JSON.parse(localStorage.getItem(key) || '[]').length > 0)) {
            showToast('warning', 'Sync or discard pending changes before logging out.');
            return;
        }
    } catch (error) {
        showToast('error', 'Pending data could not be read. Logout cancelled to protect your changes.');
        return;
    }
    confirmAction("Logout ചെയ്യണോ?", async () => {
        if (businessApi) { try { await businessApi.logout(); } catch (error) { showToast('error', error.message); return; } }
        try {
            localStorage.removeItem('kafakAdmin');
            localStorage.removeItem('kafakAdminLoggedIn');
            localStorage.removeItem('kafakAdminUser');
            localStorage.removeItem('activeAdminTab');
            localStorage.removeItem('allOrdersCache');
            localStorage.removeItem('adminRatesCache');
        } catch (e) { console.error(e); }
        window.location.href = "index.html";
    });
};

// INITIALIZATION
document.addEventListener('DOMContentLoaded', async function () {
    if (!isStorageAvailable()) return;
    if (businessApi) await restoreBusinessSession();

    try {
        if (localStorage.getItem('kafakAdmin') === 'true') {
            showDashboard();

            const savedTab = localStorage.getItem('activeAdminTab');
            if (savedTab) {
                const tabTrigger = document.querySelector(`button[data-bs-target="${savedTab}"]`);
                if (tabTrigger) { const tab = new bootstrap.Tab(tabTrigger); tab.show(); }
            }
        } else {
            document.getElementById('login-section').style.display = 'flex';
            document.getElementById('dashboard-section').style.display = 'none';
        }

        // 🔥 ആദ്യമായി ലോഡ് ചെയ്യുമ്പോൾ കാഷെ ഉണ്ടെങ്കിൽ അത് കാണിക്കാൻ
        // Already inside DOMContentLoaded: another listener here would never run.
            setTimeout(() => {
                if (localStorage.getItem('kafakAdmin') !== 'true') return;
                if (window.trackingBalance && window.trackingBalance.fetched) {
                    if (typeof updateBalanceUI === 'function') updateBalanceUI();
                }

                // ബാക്ക്ഗ്രൗണ്ടിൽ പുതിയ ഡാറ്റ (32) എടുക്കാൻ
                if (typeof refreshTrackingBalance === 'function') {
                    refreshTrackingBalance(true);
                }
            }, 1500); // 1.5 സെക്കൻഡ് ഡിലേ
        const tabEls = document.querySelectorAll('button[data-bs-toggle="pill"]');
        tabEls.forEach(tabEl => {
            tabEl.addEventListener('shown.bs.tab', function (event) {
                // 1. ടാബ് മാറുന്നത് സേവ് ചെയ്യുന്നു
                localStorage.setItem('activeAdminTab', event.target.getAttribute('data-bs-target'));

                // 2. 🔥 SMART SEARCH RE-SORTING
                // സെർച്ച് ബോക്സിൽ വാല്യൂ ഉണ്ടെങ്കിൽ, പുതിയ ടാബ് അനുസരിച്ച് റിസൾട്ട് ക്രമീകരിക്കാൻ filterOrders() വീണ്ടും വിളിക്കുന്നു.
                let searchInput = document.getElementById('searchInput');
                if (searchInput && searchInput.value.trim() !== "") {
                    filterOrders();
                } else {
                    // സെർച്ച് ഇല്ലെങ്കിൽ മാത്രം സ്ക്രോൾ മുകളിലേക്ക് ആക്കുന്നു
                    localStorage.setItem('lastScrollPosition', 0);
                }
            });
        });
    } catch (e) { console.error("Init Error:", e); }
});

// 🔥 1. GLOBAL UI BEAUTIFIER & INITIALIZER
function showDashboard() {
    document.getElementById('login-section').style.display = 'none';
    document.getElementById('dashboard-section').style.display = 'block';

    // 🔥 മാസ്റ്റർ ലോഗിൻ ചെക്കിങ് (Salary & Settings Hide ചെയ്യാൻ)
    let isMasterUser = (businessApi ? localStorage.getItem('kafakAdminRole') === 'master' : localStorage.getItem('kafakAdminUser') === 'master');

    if (!isMasterUser) {
        // സാധാരണ Admin ആണെങ്കിൽ Settings ബട്ടണും Salary ഓപ്ഷനും മായ്ച്ചു കളയുന്നു
        $('[data-bs-target="#settingsModal"]').hide();
        $('#exp-category option[value="Salary"]').remove(); // HTML-ൽ ഉള്ള Salary ഡിലീറ്റ് ചെയ്യുന്നു
        $('#edit-exp-cat option[value="Salary"]').remove();
    } else {
        // Master ആണെങ്കിൽ എല്ലാം കാണിക്കുന്നു
        $('[data-bs-target="#settingsModal"]').show();
        if ($('#exp-category option[value="Salary"]').length === 0) {
            $('#exp-category').append('<option value="Salary">Salary / Wages</option>');
        }
    }

    // 🔥 BEAUTIFUL EXPENSE UI CSS INJECTION (ഡാഷ്‌ബോർഡ് തുറക്കുമ്പോൾ തന്നെ വർക്ക് ആകും)
    if (!$('#custom-expense-css').length) {
        $('<style id="custom-expense-css">').html(`
            #expense-form input, #expense-form select, #expense-form textarea {
                border: 2px solid #cbd5e1 !important;
                border-radius: 10px !important;
                padding: 12px 15px !important;
                background-color: #f8fafc !important;
                font-weight: 700 !important;
                color: #1e293b !important;
                font-size: 14px !important;
                transition: all 0.3s ease;
            }
            #expense-form input:focus, #expense-form select:focus, #expense-form textarea:focus {
                border-color: #2563eb !important;
                background-color: #ffffff !important;
                box-shadow: 0 0 0 4px rgba(37, 99, 235, 0.1) !important;
                outline: none !important;
            }
            #expense-form .form-label, #expense-form label {
                font-size: 11px !important;
                font-weight: 800 !important;
                color: #64748b !important;
                text-transform: uppercase !important;
                margin-bottom: 6px !important;
                letter-spacing: 0.5px;
            }
            #btn-save-exp {
                background: #0f172a !important;
                border-radius: 12px !important;
                font-size: 14px !important;
                font-weight: 800 !important;
                padding: 14px !important;
                letter-spacing: 1px !important;
                text-transform: uppercase !important;
                border: none !important;
                margin-top: 10px;
            }
                .btn-refund-icon {
                background: #fee2e2;
                border: 1px solid #fecaca;
                color: #dc2626;
                border-radius: 6px;
                padding: 1px 6px;
                font-size: 10px;
                transition: all 0.3s ease;
            }
            .btn-refund-icon.active-refund {
                background: #dc2626 !important;
                color: white !important;
                box-shadow: 0 0 8px rgba(220, 38, 38, 0.4);
            }
        `).appendTo('head');
    }

    fetchRatesBackground();
    processOfflineReverts();
    fetchOrders();
    fetchInventoryBg();
    injectLeftDrawer();
    window.mountExpensePurchase?.(businessApi,document.getElementById('expense-form'));
}

// --- CONFIG & VARIABLES ---
let courierRates = JSON.parse(localStorage.getItem('adminRatesCache')) || {};

let allOrders = [];
let html5QrCode;
let scanMode = '';
let scanStep = 0;
let tempOid = null;

// --- HELPERS ---
function showToast(icon, title) {
    Swal.fire({
        toast: true, position: 'top-end', showConfirmButton: false, timer: 1500,
        icon: icon, title: title,
        didOpen: (toast) => { toast.addEventListener('mouseenter', Swal.stopTimer); toast.addEventListener('mouseleave', Swal.resumeTimer); }
    });
}

function confirmAction(text, callback) {
    Swal.fire({
        text: text, icon: 'question', showCancelButton: true, confirmButtonColor: '#000', cancelButtonColor: '#f2f2f2', confirmButtonText: 'Yes',
        customClass: { popup: 'ios-popup', title: 'ios-title', confirmButton: 'ios-btn', cancelButton: 'ios-btn-cancel' }
    }).then((result) => { if (result.isConfirmed) callback(); });
}

// 🔥 BACKGROUND RATE FETCHER (Fixed: Dynamic Providers & UI Update)
function fetchRatesBackground() {
    let cached = localStorage.getItem('adminRatesCache');

    if (cached && cached !== "{}" && cached !== "null") {
        let parsed = JSON.parse(cached);
        if (Object.keys(parsed).length > 0) {
            courierRates = parsed;
            // 🔥 ഷീറ്റിൽ നിന്നുള്ള കൊറിയർ പേരുകൾ എടുക്കുന്നു
            let tempProviders = new Set();
            for (let stateKey in parsed) {
                if (stateKey !== 'prices' && stateKey !== '_providers' && typeof parsed[stateKey] === 'object') {
                    // Get provider names from keys (e.g., "KERALA DTDC" -> "DTDC")
                    let parts = stateKey.split('_');
                    if (parts.length > 1 && parts[1] !== 'DEFAULT') tempProviders.add(parts[1]);

                    let spaceParts = stateKey.split(' ');
                    let lastWord = spaceParts[spaceParts.length - 1];
                    if (spaceParts.length > 1 && lastWord !== 'DEFAULT' && lastWord !== 'INDIA') tempProviders.add(lastWord);
                }
            }
            if (parsed._providers && parsed._providers.length > 0) {
                availableProviders = parsed._providers;
            } else if (tempProviders.size > 0) {
                availableProviders = Array.from(tempProviders);
            }
        }
    }

    console.log("🔄 Fetching latest rates from server...");
    (window.KAFAK_BACKEND === 'business' ? (async () => {
        const api = new KafakBusinessApi();
        const products = await api.catalog();
        if (!products.length) throw Error('No active products are configured.');
        return api.request('/public/rates?' + new URLSearchParams({sku: products[0].sku}));
    })() : fetch(`${scriptURL}?action=getRates`).then(res => res.json()))
        .then(data => {
            if (data.result === 'success' && data.rates) {
                courierRates = data.rates;

                let tempProviders = new Set();
                for (let stateKey in data.rates) {
                    if (stateKey !== 'prices' && stateKey !== '_providers' && typeof data.rates[stateKey] === 'object') {
                        let parts = stateKey.split('_');
                        if (parts.length > 1 && parts[1] !== 'DEFAULT') tempProviders.add(parts[1]);

                        let spaceParts = stateKey.split(' ');
                        let lastWord = spaceParts[spaceParts.length - 1];
                        if (spaceParts.length > 1 && lastWord !== 'DEFAULT' && lastWord !== 'INDIA') tempProviders.add(lastWord);
                    }
                }

                if (data.rates._providers && data.rates._providers.length > 0) {
                    availableProviders = data.rates._providers;
                } else if (tempProviders.size > 0) {
                    availableProviders = Array.from(tempProviders);
                }

                localStorage.setItem('adminRatesCache', JSON.stringify(courierRates));
                console.log("✅ Rates Updated & Saved to LocalStorage");

                if (typeof allOrders !== 'undefined' && allOrders && allOrders.length > 0) {
                    filterOrders(false);
                }
            }
        })
        .catch(err => console.log("⚠️ Rate fetch failed"));
}

// --- CORE FUNCTIONS ---
// 🔥 NEW: URL Search Logic Separate Function
// 🔥 1. NEW: URL Search Logic Function (ഇത് admin.js-ൽ എവിടെയെങ്കിലും ചേർക്കുക)
function handleUrlSearch() {
    const urlParams = new URLSearchParams(window.location.search);
    const searchQ = urlParams.get('search');

    if (searchQ) {
        // Search Box-ൽ ഐഡി സെറ്റ് ചെയ്യുന്നു
        document.getElementById('searchInput').value = searchQ;
        // ഫിൽട്ടർ ചെയ്യുന്നു (കാർഡ് കാണിക്കുന്നു)
        filterOrders();

        // 🔥 URL ക്ലീൻ ചെയ്യുന്നു (ഇത് ഉള്ളതുകൊണ്ട് Refresh അടിച്ചാൽ ഫുൾ ഡാറ്റ വരും)
        window.history.replaceState(null, '', 'admin.html');
    }
}

// 🔥 2. UPDATED: FETCH ORDERS (Fixes Search Issue & Adds Pre-Indexing)
function fetchOrders(forceLoad = false) {
    const fetchSerial=++businessFetchSerial;
    let savedOrders = businessApi ? null : localStorage.getItem('allOrdersCache');
    let hasData = false;

    // 🔥 പുതിയ ഫംഗ്ഷൻ: സെർച്ച് 100 മടങ്ങ് വേഗത്തിലാക്കാൻ എല്ലാ ഡാറ്റയും ഒറ്റ സ്ട്രിംഗ് ആക്കുന്നു
    const buildSearchString = (orders) => {
        orders.forEach(o => {
            o._searchStr = `${o.name || ''} ${o.orderid || ''} ${o.house || ''} ${o.place || ''} ${o.postoffice || ''} ${o.district || ''} ${o.state || ''} ${o.pincode || ''} ${o.phone || ''} ${o.whatsapp || ''} ${o.paidNum || ''}`.toLowerCase();
        });
    };

    // A. Cache ഉണ്ടെങ്കിൽ ലോഡ് ചെയ്യുന്നു
    if (savedOrders) {
        allOrders = JSON.parse(savedOrders);
        buildSearchString(allOrders); // 🔥 കാഷെയിൽ നിന്നും വരുമ്പോഴും ഇൻഡക്സ് ചെയ്യുന്നു
        filterOrders(false);
        hasData = true;
        handleUrlSearch();
    }

    if (hasData && !forceLoad) return;

    // B. Server Fetch
    document.getElementById('loader').style.display = 'flex';
    (businessApi ? businessApi.feed() : fetch(`${scriptURL}?action=getAllOrders`).then(res => res.json()))
        .then(response => {
            if(businessApi&&fetchSerial!==businessFetchSerial)return;
            if(businessApi){
                businessHistoryNext=response.next||null;businessHistoryGroups=response.remainingGroups||[];window.businessDefaultProduct=response.defaultProduct;window.businessProductNames=response.products||[];
                if(!window.businessProductsInitialized){window.activeProducts=new Set(response.defaultProduct?[response.defaultProduct]:response.products||[]);window.businessProductsInitialized=true;}
            }
            document.getElementById('loader').style.display = 'none';
            if (response.result === 'success') {
                let serverOrders = response.data;
                let pendingUpdates = JSON.parse(localStorage.getItem('pendingUpdates') || "[]");

                // 🔥 CRITICAL FIX: സിങ്ക് ചെയ്യാത്ത ലോക്കൽ ഡാറ്റ (Tracking, Status, Courier) തിരികെ കാർഡുകളിലേക്ക് വെക്കുന്നു! (റിഫ്രഷ് അടിച്ചാലും പോവില്ല)
                if (pendingUpdates.length > 0) {
                    serverOrders.forEach(o => {
                        let pStat = pendingUpdates.find(u => u.oid === o.orderid && u.action !== 'meta' && u.action !== 'paidNum' && u.action !== 'phones');
                        if (pStat) {
                            o.Status = pStat.status;
                            if (pStat.tracking) o.tracking = pStat.tracking; // ട്രാക്കിങ് നമ്പർ നിലനിർത്താൻ
                            if (pStat.actionDate) {
                                if (pStat.status === 'Paid') o.paidDate = pStat.actionDate;
                                if (pStat.status === 'Dispatched') o['Dispatched Date'] = pStat.actionDate;
                                if (pStat.status === 'Completed' || pStat.status === 'Delivered') o['Delivered Date'] = pStat.actionDate;
                            }
                        }

                        let pMeta = pendingUpdates.find(u => u.oid === o.orderid && u.action === 'meta' && u.meta !== undefined);
                        if (pMeta) {
                            o.adminMeta = pMeta.meta;
                            if (pMeta.provider !== undefined) {
                                o.provider = pMeta.provider;
                                o.Courier_Provider = pMeta.provider;
                                o.Courier_Charge = pMeta.charge;
                                o.Grand_Total = pMeta.total;
                                o.grandTotal = pMeta.total;
                            }
                        }

                        let pPaidNum = pendingUpdates.find(u => u.oid === o.orderid && u.action === 'paidNum');
                        if (pPaidNum) o.paidNum = pPaidNum.num;

                        let pPhones = pendingUpdates.find(u => u.oid === o.orderid && u.action === 'phones');
                        if (pPhones) {
                            o.phone = pPhones.data.phone;
                            o.whatsapp = pPhones.data.whatsapp;
                            o.altphone = pPhones.data.altphone;
                            o.paidNum = pPhones.data.paidNum;
                        }
                    });
                }

                allOrders = serverOrders;
                buildSearchString(allOrders);
                localStorage.setItem('allOrdersCache', JSON.stringify(allOrders));
                filterOrders(false);
                updateSyncButtonUI();
                fetchDashboardDataBg();
                handleUrlSearch();

                if ((forceLoad || businessApi) && typeof refreshTrackingBalance === 'function') refreshTrackingBalance(true);
            }
        })
        .catch(err => {
            document.getElementById('loader').style.display = 'none';
            if (businessApi && fetchSerial !== businessFetchSerial) return;
            if (err.status === 401) {
                // Keep drafts and cached orders intact while the user signs in again.
                localStorage.removeItem('kafakAdmin');
                localStorage.removeItem('kafakAdminRole');
                document.getElementById('dashboard-section').style.display = 'none';
                document.getElementById('login-section').style.display = 'flex';
                document.getElementById('loginMsg').innerText = 'Your session expired. Sign in again. Pending changes are saved on this device.';
                return;
            }
            console.error('Order refresh failed:', err);
            if (!hasData) alert(err.message || 'Unable to refresh orders. Please retry.');
        });
}


// 🔥 RENDER TABS (With PERFECT Date Grouping & State Filters)
// 🔥 1. RENDER TABS (With DIRECT Courier Full Amount Fix & Refunded Filter)
// Cheruthen chips share the existing tab/date summaries and only filter their own order list.
function orderHasCheruthen(order) {
    const isCheruthen = value => String(value || '').trim().toLowerCase() === 'cheruthen';
    return order.items?.length ? order.items.some(item => isCheruthen(item.product)) : isCheruthen(order.product || order.Product);
}
function addCheruthenPacks(counts, order) {
    const items = order.items?.length ? order.items : order.Order_Items?.length ? order.Order_Items : [{product:order.product || order.Product,packGrams:order.packGrams || order['Pack Grams'],quantity:order.quantity || order.Quantity}];
    items.forEach(item => {
        if (String(item.product || '').trim().toLowerCase() !== 'cheruthen') return;
        const grams = Number(item.packGrams), quantity = Number(item.quantity);
        if (!Number.isSafeInteger(quantity) || quantity < 1) return;
        const key = [300,650].includes(grams) ? grams : 'other';
        counts[key] = (counts[key] || 0) + quantity;
    });
    return counts;
}
function courierCostText(value) { return (Math.round(Number(value) * 100) / 100).toLocaleString('en-IN', {maximumFractionDigits:2}); }
function matchesCheruthenStateView(order) {
    const selected = window.activeStateFilter;
    if (!selected) return true;
    const state = String(order.state || order.State || '').trim().toUpperCase();
    const key = !state || state === 'KERALA' ? 'KL' : state.includes('LAK') ? 'LD' : state.includes('KARN') ? 'KA' : state.includes('TAMIL') || state.includes('TN') ? 'TN' : 'OTHER';
    return key === selected;
}
function cheruthenFilterChip(count, tabKey, groupId = '') {
    if (!count || (typeof count === 'object' && !Object.keys(count).length)) return '';
    const detail = typeof count === 'object' ? Object.keys(count).sort((a,b) => Number(a)-Number(b)).map(g => g === 'other' ? String(count[g]) : `${count[g]}×${g}g`).join(', ') : count;
    const listId = {new:'list-sub-new',sent:'list-sub-sent',paid_new:'list-paid-new',paid_print:'list-paid-printed',disp_new:'list-disp-new',disp_track:'list-disp-tracked'}[tabKey];
    return `<button type="button" class="cheruthen-filter border-0 rounded-pill fw-bold px-2 py-1" style="font-size:10px;line-height:1.2;color:#a000bb;background:transparent;" data-list-id="${listId}" data-group-id="${groupId}" aria-pressed="false" title="Orders containing Cheruthen; click again to show all" onclick="toggleCheruthenFilter(event,this)"><i class="fas fa-wine-bottle me-1" aria-hidden="true"></i>Cheruthen ${detail}</button>`;
}
window.clearCheruthenFilter = function () {
    const active = window.cheruthenFilter;
    window.cheruthenFilter = null;
    document.querySelectorAll('.cheruthen-filter').forEach(chip => {
        chip.classList.remove('active-filter');chip.setAttribute('aria-pressed','false');chip.style.backgroundColor='transparent';chip.style.color='#a000bb';
    });
    const list = active && document.getElementById(active.listId);
    if (list) list.querySelectorAll('[data-card-cheruthen],.sticky-date-wrapper').forEach(el => el.style.display='');
};
window.applyCheruthenFilter = function () {
    const active = window.cheruthenFilter;if (!active) return;
    const list = document.getElementById(active.listId);
    const chip = list && [...list.querySelectorAll('.cheruthen-filter')].find(el => el.dataset.groupId === active.groupId);
    if (!chip) { window.clearCheruthenFilter();return; }
    chip.classList.add('active-filter');chip.setAttribute('aria-pressed','true');chip.style.backgroundColor='#a000bb';chip.style.color='#fff';
    const cards = [...list.querySelectorAll('[data-card-cheruthen]')];
    const visibleGroups = new Set();
    cards.forEach(card => {
        const hidden = (!active.groupId || card.dataset.cardGroup === active.groupId) && card.dataset.cardCheruthen !== '1';
        card.style.display = hidden ? 'none' : '';
        if (!hidden) visibleGroups.add(card.dataset.cardGroup);
    });
    if (!active.groupId) list.querySelectorAll('.sticky-date-wrapper').forEach(header => {
        header.style.display=visibleGroups.has(header.dataset.orderGroup)?'':'none';
    });
};
window.toggleCheruthenFilter = function (event, chip) {
    if (event) { event.preventDefault();event.stopPropagation(); }
    const next={listId:chip.dataset.listId,groupId:chip.dataset.groupId||''};
    const old=window.cheruthenFilter;
    const turnOff=old&&old.listId===next.listId&&old.groupId===next.groupId;
    window.clearCheruthenFilter();
    if (turnOff) return;
    const list=document.getElementById(next.listId);if (!list) return;
    list.querySelectorAll('.courier-filter,.qty-filter,.ord-filter').forEach(el=>{el.classList.remove('active-filter');el.style.backgroundColor='transparent';el.style.color='#64748b';});
    list.querySelectorAll('[data-card-cheruthen],.sticky-date-wrapper').forEach(el=>el.style.display='');
    window.cheruthenFilter=next;
    const historyKey={'list-sub-sent':'sent','list-disp-new':'disp_new','list-disp-tracked':'disp_track'}[next.listId];
    if (!next.groupId&&historyKey&&window.expandedOrderHistory&&!window.expandedOrderHistory[historyKey]) {
        window.expandedOrderHistory[historyKey]=true;renderTabsWithLimit();return;
    }
    window.applyCheruthenFilter();
};

function renderTabs(orders, externalCounts = null) {
    const customerStats = buildCustomerStats(allOrders);
    const localOrderCounts = new Map();
    allOrders.forEach(order => {
        const phone=String(order.phone||'').replace(/[^0-9]/g,'').slice(-10);
        if(phone&&String(order.Status||'Pending').trim()!=='Refunded')localOrderCounts.set(phone,(localOrderCounts.get(phone)||0)+1);
    });
    const createCardHTML = (...args) => {
        while (args.length < 6) args.push(undefined);
        return window.createCardHTML(...args, customerStats);
    };
    const listNew = document.getElementById('list-sub-new');
    const listSent = document.getElementById('list-sub-sent');
    const listPaidNew = document.getElementById('list-paid-new');
    const listPaidPrinted = document.getElementById('list-paid-printed');
    const listDispNew = document.getElementById('list-disp-new');
    const listDispTracked = document.getElementById('list-disp-tracked');
    let pendingUpdates = JSON.parse(localStorage.getItem('pendingUpdates') || "[]");

    // 🔥 SMART CLEANUP: പഴയ കസ്റ്റമേഴ്സിന്റെ പഴയ 'P' ടാഗുകൾ തനിയെ ഒഴിവാക്കുന്നു
    orders.forEach(o => {
        let metaStr = String(o.adminMeta || '');
        if (metaStr.includes('P_') && o.timestamp) {
            let pMatch = metaStr.match(/P_(\d+)/);
            if (pMatch) {
                let pTime = parseInt(pMatch[1]);
                let oTime = new Date(o.timestamp).getTime();
                if (pTime < (oTime - 60000)) {
                    o.adminMeta = metaStr.replace(/P_\d+/g, '').replace(/[PST]/g, '').replace(/\s+/g, ' ').trim();
                }
            }
        }
    });

    // Per-render caches: fresh after edits, shared by ranking, sorting and cards.
    const pendingById = new Map();
    pendingUpdates.forEach(u => {
        if (u.action !== 'meta' && u.action !== 'paidNum' && !pendingById.has(u.oid)) pendingById.set(u.oid, u);
    });
    const orderInfoCache = new Map();
    const getOrderInfo = (o) => {
        if (orderInfoCache.has(o)) return orderInfoCache.get(o);
        let local = pendingById.get(o.orderid);
        let status = (local && local.status) ? local.status : (o.Status || 'Pending');

        // 🔥 Safe Date Parser (With OID Fix Included)
        let parseDt = (val) => {
            if (!val) return new Date(0);
            let dt = KafakDates.parse(val);
            if (isNaN(dt.getTime()) && typeof parseOrderDate === 'function') dt = parseOrderDate(val, o.orderid);
            return isNaN(dt.getTime()) ? new Date(0) : dt;
        };

        let tDate = parseDt(o.timestamp || o.Date || o.date);
        let pDateStr = (status === 'Paid' && local?.actionDate) ? local.actionDate : (o.paidDate || o['Paid Date'] || o.timestamp || o.Date || o.date);
        let pDate = parseDt(pDateStr);

        let sheetDispDate = o['Dispatched Date'] || o.Dispatched_Date || o.dispatchedDate || o.actionDate;
        let dDateStr = (status === 'Dispatched' && local?.actionDate) ? local.actionDate : (sheetDispDate || pDateStr);
        let dDate = parseDt(dDateStr);

        let metaStr = String(o.adminMeta || '');
        let isPrinted = metaStr.includes('P');
        let printTimeMatch = metaStr.match(/P_(\d+)/);
        let printDateRaw = printTimeMatch ? parseInt(printTimeMatch[1]) : pDateStr;
        let printDate = parseDt(printDateRaw);

        const info = { status, tDate, pDate, dDate, pDateStr, dDateStr, isPrinted, printDateRaw, printDate };
        orderInfoCache.set(o, info);
        return info;
    };

    window.paidRankMap = {};
    let sourceOrders = (typeof allOrders !== 'undefined' && allOrders.length > 0) ? allOrders : orders;

    let rankOrds = sourceOrders.filter(o => {
        let stat = getOrderInfo(o).status;
        return ['Paid', 'Dispatched', 'Delivered', 'Completed'].includes(stat);
    });

    rankOrds.sort((a, b) => getOrderInfo(a).pDate.getTime() - getOrderInfo(b).pDate.getTime());

    let currentRankMonth = "";
    let rankCounter = 1;

    rankOrds.forEach(o => {
        let dDate = getOrderInfo(o).pDate;
        if (dDate.getTime() > 0) {
            let mStr = dDate.getMonth() + "-" + dDate.getFullYear();
            if (mStr !== currentRankMonth) {
                currentRankMonth = mStr;
                rankCounter = 1;
            }
            window.paidRankMap[o.orderid] = rankCounter;
            rankCounter++;
        }
    });

    const getTopActionsHtml = (id) => {
        // 🔥 Tracking Control Panel HTML (ഒതുക്കത്തിൽ ഡിസൈൻ ചെയ്തത്)
        const trackingPanelHtml = `
        <div class="d-flex align-items-center justify-content-between p-2 mt-2 mb-3 rounded shadow-sm w-100" style="background-color: #f8fafc; border: 1px solid #cbd5e1; font-size: 12px;">
            <div class="form-check form-switch m-0 d-flex align-items-center gap-2">
                <input class="form-check-input mt-0" type="checkbox" id="auto-track-toggle" checked style="cursor:pointer; transform: scale(1.2);">
                <label class="form-check-label fw-bold text-dark mb-0" for="auto-track-toggle">Auto-Track</label>
            </div>
            <div class="d-flex align-items-center gap-1 tracking-balance-display-class">
                <span class="badge bg-primary shadow-sm" style="font-size:10px;">Normal: ?</span>
                <span class="badge bg-danger shadow-sm" style="font-size:10px;">Speed: ?</span>
            </div>
            <button class="btn btn-sm btn-white border shadow-sm py-1 px-2" onclick="refreshTrackingBalance(true)" title="Refresh Balance">
                <i class="fas fa-sync-alt text-primary" style="font-size:11px;"></i>
            </button>
        </div>
        `;

        if (id === 'paid_new') return `
        <div class="d-flex justify-content-between align-items-center px-1 w-100">
            <div class="d-flex gap-2">
                <button onclick="startScanner('dispatch')" class="btn btn-sm btn-dark rounded-pill px-3 fw-bold small"><i class="fas fa-qrcode"></i> Scan</button>
                <button onclick="startScanner('verify')" class="btn btn-sm btn-outline-primary rounded-pill px-3 fw-bold small bg-white"><i class="fas fa-check-double"></i> Verify</button>
            </div>
            <div class="d-flex gap-2">
                <button onclick="toggleSelectAll()" class="btn btn-sm btn-light fw-bold text-secondary border-0 small btn-select-all"><i class="far fa-square"></i> All</button>
                <button onclick="printSelected()" class="btn btn-sm btn-print-yellow rounded-pill px-3 fw-bold small">🖨️ Print</button>
            </div>
        </div>
        ${trackingPanelHtml}`; // ഇവിടെയാണ് പാനൽ വരുന്നത്

        if (id === 'paid_print') return `
        <div class="d-flex justify-content-between align-items-center px-1 w-100">
            <div class="d-flex gap-2">
                <button onclick="startScanner('dispatch')" class="btn btn-sm btn-dark rounded-pill px-3 fw-bold small"><i class="fas fa-qrcode"></i> Scan</button>
                <button onclick="startScanner('verify')" class="btn btn-sm btn-outline-primary rounded-pill px-3 fw-bold small bg-white"><i class="fas fa-check-double"></i> Verify</button>
            </div>
            <div class="d-flex gap-2">
                <button onclick="toggleSelectAll()" class="btn btn-sm btn-light fw-bold text-secondary border-0 small btn-select-all"><i class="far fa-square"></i> All</button>
                <button onclick="printSelected('printed')" class="btn btn-sm btn-print-yellow rounded-pill px-3 fw-bold small">🖨️ Reprint</button>
            </div>
        </div>
        ${trackingPanelHtml}`; // ഇവിടെയും പാനൽ വരും

        if (id === 'disp_new') return `
        <div class="text-center mb-3 w-100">
            <button onclick="startScanner('tracking')" class="btn btn-outline-primary rounded-pill px-4 py-2 fw-bold border-2 small">
                <i class="fas fa-barcode"></i> Courier Scan
            </button>
        </div>`;

        // 🔥 നമ്മൾ പുതിയതായി ചേർത്ത Tracked ടാബിലെ ബട്ടണും ടോട്ടൽ തുകയും
        if (id === 'disp_track') {
            let totalIPBooking = 0;
            if (typeof allOrders !== 'undefined') {
                allOrders.forEach(o => {
                    let m = String(o.adminMeta || '');
                    if (['Dispatched', 'Completed', 'Delivered'].includes(o.Status || 'Pending') && (o.tracking || m.includes('T')) && m.includes('IB_')) {
                        let match = m.match(/IB_(\d+)/);
                        if (match) totalIPBooking += parseInt(match[1]);
                    }
                });
            }

            let btnText = totalIPBooking > 0 ? `<i class="fas fa-cloud-upload-alt me-1"></i> India Post Book (Total: ₹${totalIPBooking})` : `<i class="fas fa-cloud-upload-alt me-1"></i> Book at India Post`;

            return `
            <div class="d-flex justify-content-end align-items-center px-1 w-100 mb-2 mt-2 gap-2">
                <button onclick="toggleSelectAll()" class="btn btn-sm btn-light fw-bold text-secondary border-0 small btn-select-all shadow-sm"><i class="far fa-square"></i> All</button>
                <button class="btn btn-sm btn-danger rounded-pill fw-bold border-2 shadow-sm" style="font-size:11px; padding: 6px 15px; background-color:#dc2626; color:white;" onclick="bookSelectedAtIndiaPost()">
                    ${btnText}
                </button>
            </div>`;
        }

        return '';
    };

    const initListHtml = (id) => `
        <div id="sticky-header-${id}" class="sticky-top pt-2 pb-2 mb-3 shadow-sm border-bottom border-2" style="top: 176px; border-radius: 10px; z-index: 1010; margin-left:auto; margin-right:auto; padding-left:12px; padding-right:12px; background: rgba(255, 255, 255, 0.96); backdrop-filter: blur(8px); display:none;"></div>
        ${getTopActionsHtml(id)}
    `;

    if (listNew) listNew.innerHTML = initListHtml('new');
    if (listSent) listSent.innerHTML = initListHtml('sent');
    if (listPaidNew) listPaidNew.innerHTML = initListHtml('paid_new');
    if (listPaidPrinted) listPaidPrinted.innerHTML = initListHtml('paid_print');

    let bulkDispBtn = `
    <div class="d-flex justify-content-center mb-3 px-2 w-100">
        <button class="btn btn-sm btn-outline-success rounded-pill fw-bold border-2 shadow-sm" style="font-size:11px; padding: 6px 15px;" onclick="bulkCompleteOrders('disp_new')">
            <i class="fas fa-check-double me-1"></i> Auto-Complete (Older than 3 days)
        </button>
    </div>`;

    let bulkTrackBtn = `
    <div class="d-flex justify-content-center mb-3 px-2 w-100">
        <button class="btn btn-sm btn-outline-success rounded-pill fw-bold border-2 shadow-sm" style="font-size:11px; padding: 6px 15px;" onclick="bulkCompleteOrders('disp_tracked')">
            <i class="fas fa-check-double me-1"></i> Auto-Complete (Older than 3 days)
        </button>
    </div>`;

    if (listDispNew) listDispNew.innerHTML = initListHtml('disp_new') + bulkDispBtn;
    if (listDispTracked) listDispTracked.innerHTML = initListHtml('disp_track') + bulkTrackBtn;

    let counts = { pending: 0, paid: 0, dispatched: 0 };
    let btlCounts = { pending: 0, paid: 0, dispatched: 0 };
    let subCounts = { new: 0, sent: 0, paid_new: 0, paid_print: 0, disp_new: 0, disp_track: 0 };

    let stateStats = {
        new: { lak: 0, kar: 0, tn: 0, other: 0 },
        sent: { lak: 0, kar: 0, tn: 0, other: 0 },
        paid_new: { lak: 0, kar: 0, tn: 0, other: 0 },
        paid_print: { lak: 0, kar: 0, tn: 0, other: 0 },
        disp_new: { lak: 0, kar: 0, tn: 0, other: 0 },
        disp_track: { lak: 0, kar: 0, tn: 0, other: 0 }
    };

    let pNewQty = 0, pPrintQty = 0, dNewQty = 0, dTrackQty = 0;

    orders.sort((a, b) => {
        let infoA = getOrderInfo(a), infoB = getOrderInfo(b);
        const statusPriority = { 'Pending': 1, 'Sent': 1, 'Paid': 2, 'Dispatched': 3, 'Completed': 4, 'Archive': 5 };
        let statA = statusPriority[infoA.status] || 9, statB = statusPriority[infoB.status] || 9;
        if (statA !== statB) return statA - statB;

        let dateA, dateB;
        if (statA === 2) {
            dateA = infoA.isPrinted ? infoA.printDate : infoA.pDate;
            dateB = infoB.isPrinted ? infoB.printDate : infoB.pDate;
        } else if (statA === 3) {
            dateA = infoA.dDate; dateB = infoB.dDate;
        } else {
            dateA = infoA.tDate; dateB = infoB.tDate;
        }

        let timeA = dateA.getTime();
        let timeB = dateB.getTime();

        return (currentSortDir === 'desc') ? timeB - timeA : timeA - timeB;
    });

    let timelineStats = {};
    let tabCourierTotal = { paid_new: 0, paid_print: 0, disp_new: 0, disp_track: 0, new: 0, sent: 0 };

    orders.forEach(o => {
        let info = getOrderInfo(o);
        let status = info.status;

        let checkStatus = status ? status.toUpperCase().trim() : '';

        // 🔥 FIX 1: COMPLETED koodathe DELIVERED aaya order-ukalum timeline-il ninnum poornnamayi ozhivakkunnu!
        if (checkStatus === 'ARCHIVE' || checkStatus === 'REFUNDED' || checkStatus === 'COMPLETED' || checkStatus === 'DELIVERED') return;

        // 🔥 FIX 2: Timeline calculation-nu munpu thanne Direct Delivery data krithyamayi edukkunnu
        if (o.adminMeta && o.adminMeta.includes('DDelivery')) {
            let match = o.adminMeta.match(/DDelivery([a-zA-Z]+)_(\d+)/);
            if (match) {
                o.provider = 'Direct';
                o.Courier_Provider = 'Direct';
                o.Courier_Charge = parseInt(match[2]) || 0;
            }
        }

        let meta = getMetaStatus(o.adminMeta, status);


        let dateKeyType = '';
        let displayDateRaw = info.tDate.getTime();

        if (status === 'Paid') {
            displayDateRaw = meta.isPrinted ? info.printDate.getTime() : info.pDate.getTime();
            dateKeyType = meta.isPrinted ? 'paid_print' : 'paid_new';
        }
        else if (['Dispatched', 'Delivered', 'Completed'].includes(status)) {
            displayDateRaw = info.dDate.getTime();
            dateKeyType = (o.tracking || meta.isTracked) ? 'disp_track' : 'disp_new';
        }
        else if (status === 'Pending') dateKeyType = 'new';
        else if (status === 'Sent') dateKeyType = 'sent';

        if (dateKeyType) {
            let lbl = getTimelineLabel(displayDateRaw);
            let fullKey = `${dateKeyType}_${lbl}`;

            if (!timelineStats[fullKey]) {
                timelineStats[fullKey] = { cost: 0, count: 0, bottles: 0, couriers: {}, qtyCounts: {}, cheruthen: {}, D: 0, C: 0, R: 0 };
            }

            if (!timelineStats[fullKey].couriers) {
                timelineStats[fullKey].couriers = {};
            }

            timelineStats[fullKey].count++;
            if (orderHasCheruthen(o) && matchesCheruthenStateView(o)) addCheruthenPacks(timelineStats[fullKey].cheruthen, o);
            let qty = parseInt(o.quantity) || 0;
            timelineStats[fullKey].bottles += qty;


            timelineStats[fullKey].qtyCounts[qty] = (timelineStats[fullKey].qtyCounts[qty] || 0) + 1;

            if (status === 'Delivered') timelineStats[fullKey].D++;
            if (status === 'Completed') timelineStats[fullKey].C++;

            if (['Pending', 'Sent', 'Paid', 'Dispatched', 'Delivered', 'Completed'].includes(status)) {
                let actualC = parseFloat(o.Actual_Courier_Cost) || parseFloat(o.actualCourierCost) || 0;
                let totalC = parseFloat(o.Courier_Charge) || 0;
                if (totalC <= 0) totalC = getCourierRate(o.state, o.provider || o.Courier_Provider, qty);
                if (actualC <= 0) actualC = getBaseCourierRate(o.state || o.State, o.provider || o.Courier_Provider, qty);

                let rawProvider = String(o.provider || o.Courier_Provider || o['Courier Provider'] || 'Other').trim();

                // 🔥 FIX 2: DIRECT COURIER FIX (ടൈംലൈനിൽ മാർജിൻ ഇല്ലാതെ ഫുൾ എമൗണ്ട് കാണിക്കാൻ)
                if (rawProvider.toUpperCase() === 'DIRECT') {
                    actualC = totalC;
                }

                let shortProvider = rawProvider.replace(/Courier|Couriers|Logistics/ig, '').trim();
                if (shortProvider.length > 12) {
                    shortProvider = shortProvider.substring(0, 10) + '..';
                }
                if (!shortProvider) shortProvider = 'Other';

                if (!timelineStats[fullKey].couriers[shortProvider]) {
                    timelineStats[fullKey].couriers[shortProvider] = { count: 0, cost: 0 };
                }
                timelineStats[fullKey].couriers[shortProvider].count++;
                timelineStats[fullKey].couriers[shortProvider].cost += actualC;

                timelineStats[fullKey].cost += actualC;

                if (status === 'Dispatched' || status === 'Paid') {
                    if (tabCourierTotal[dateKeyType] !== undefined) {
                        tabCourierTotal[dateKeyType] += actualC;
                    }
                }
            }
        }
    });

    let lastDateMap = { new: '', sent: '', paid_new: '', paid_print: '', disp_new: '', disp_track: '' };
    let firstDateFlags = { new: true, sent: true, paid_new: true, paid_print: true, disp_new: true, disp_track: true };

    let oldTrackingCount = 0, oldSentCount = 0, oldPendingCount = 0, oldDispNewCount = 0;
    const recentActivityDays = adminRecentActivityDays(orders.flatMap(order => {
        if (!matchesCheruthenStateView(order)) return [];
        const info = getOrderInfo(order);
        if (info.status === 'Sent') return [{tab:'sent', time:info.tDate.getTime()}];
        if (info.status === 'Dispatched') {
            const tracked = order.tracking || getMetaStatus(order.adminMeta, info.status).isTracked;
            return [{tab:tracked ? 'disp_track' : 'disp_new', time:info.dDate.getTime()}];
        }
        return [];
    }));

    window.showAllSent = window.showAllSent || false;
    window.showAllPending = window.showAllPending || false;
    window.showAllDispNew = window.showAllDispNew || false;

    let htmlDrawCounts = { pending: 0, paid: 0, dispatched: 0 };
    const olderDrawCounts = {};
    const todayIST = adminDayKey(new Date());

    const cardFragments=new Map();
    const appendCard=(target,html)=>{if(!cardFragments.has(target))cardFragments.set(target,[]);cardFragments.get(target).push(html);};
    orders.forEach((d, i) => {
        let info = getOrderInfo(d);
        let status = info.status;

        if (['Paid', 'Dispatched', 'Delivered', 'Completed', 'Refunded'].includes(status)) {
            d.paidDate = info.pDateStr;
        }
        if (['Dispatched', 'Delivered', 'Completed'].includes(status)) {
            d['Dispatched Date'] = info.dDateStr;
        } else {
            delete d['Dispatched Date'];
        }

        if (status === 'Completed' || status === 'Archive' || status === 'Refunded') return;

        let meta = getMetaStatus(d.adminMeta);
        let targetList = null;
        let type = '';
        let dateKey = '';

        let qty = parseInt(d.quantity) || 0;
        let s = String(d.state || '').toUpperCase().trim();
        let stateKey = null;

        if (s && s !== 'KERALA') {
            if (s.includes('LAK')) stateKey = 'lak';
            else if (s.includes('KARN')) stateKey = 'kar';
            else if (s.includes('TAMIL') || s.includes('TN')) stateKey = 'tn';
            else stateKey = 'other';
        }

        if (window.activeStateFilter) {
            let isMatch = false;
            if (window.activeStateFilter === 'KL' && (!stateKey)) isMatch = true;
            else if (window.activeStateFilter === 'KA' && stateKey === 'kar') isMatch = true;
            else if (window.activeStateFilter === 'TN' && stateKey === 'tn') isMatch = true;
            else if (window.activeStateFilter === 'LD' && stateKey === 'lak') isMatch = true;
            else if (window.activeStateFilter === 'OTHER' && stateKey === 'other') isMatch = true;

            if (!isMatch) return;
        }

        if (status === 'Pending') {
            targetList = listNew; type = 'pending'; dateKey = 'new'; counts.pending++; subCounts.new++;
            if (stateKey) stateStats.new[stateKey]++;
        }
        else if (status === 'Sent') {
            targetList = listSent; type = 'pending'; dateKey = 'sent'; counts.pending++; subCounts.sent++;
            if (stateKey) stateStats.sent[stateKey]++;
        }
        else if (status === 'Paid') {
            type = 'paid'; counts.paid++;
            if (meta.isPrinted) {
                targetList = listPaidPrinted; dateKey = 'paid_print'; subCounts.paid_print++; pPrintQty += qty;
                if (stateKey) stateStats.paid_print[stateKey]++;
            } else {
                targetList = listPaidNew; dateKey = 'paid_new'; subCounts.paid_new++; pNewQty += qty;
                if (stateKey) stateStats.paid_new[stateKey]++;
            }
        }
        else if (status === 'Dispatched') {
            type = 'dispatched'; counts.dispatched++;
            if (d.tracking || meta.isTracked) {
                targetList = listDispTracked; dateKey = 'disp_track'; subCounts.disp_track++; dTrackQty += qty;
                if (stateKey) stateStats.disp_track[stateKey]++;
            } else {
                targetList = listDispNew; dateKey = 'disp_new'; subCounts.disp_new++; dNewQty += qty;
                if (stateKey) stateStats.disp_new[stateKey]++;
            }
        }

        if (targetList) {
            btlCounts[type] += qty;

            let displayDateRaw = info.tDate.getTime();
            if (type === 'paid') {
                displayDateRaw = meta.isPrinted ? info.printDate.getTime() : info.pDate.getTime();
            }
            if (type === 'dispatched') displayDateRaw = info.dDate.getTime();

            let dateLabel = getTimelineLabel(displayDateRaw);
            let fullKey = `${dateKey}_${dateLabel}`;



            // 🔥 SPEED BOOST FIX: type ന് പകരം dateKey ഉപയോഗിക്കുന്നു!
            if (htmlDrawCounts[dateKey] === undefined) htmlDrawCounts[dateKey] = 0;

            const createdToday = adminDayKey(info.tDate) === todayIST;
            if (adminActivityVisible(dateKey, displayDateRaw, recentActivityDays, window.expandedOrderHistory)) {

                let safeGroupId = dateKey + '_' + dateLabel.replace(/[^a-zA-Z0-9]/g, '_');

                // ഹെഡർ വരയ്ക്കുന്നു
                if (dateLabel !== lastDateMap[dateKey]) {
                    if (lastDateMap[dateKey] !== '') firstDateFlags[dateKey] = false;
                    let extraHtml = '';
                    let sStats = timelineStats[`${dateKey}_${dateLabel}`];
                    if (sStats) {
                        let courierDetails = [];
                        for (let p in sStats.couriers) {
                            courierDetails.push(`<span class="courier-filter" style="cursor:pointer; padding:2px 4px; border-radius:3px; transition:0.2s;" onclick="window.toggleCourierFilter(event, this, '${p}', '${safeGroupId}')">${p} ${sStats.couriers[p].count}: ${courierCostText(sStats.couriers[p].cost)}</span>`);
                        }
                        let courierStr = courierDetails.length > 0 ? `<span class="ms-1" style="font-size:8.5px; color:#64748b; font-weight:600; letter-spacing:0; line-height:1;">(${courierDetails.join(', ')})</span>` : '';
                        let costDisplay = sStats.cost > 0 ? `₹${courierCostText(sStats.cost)} ` : '';
                        if (courierDetails.length > 0 || sStats.cost > 0) {
                            extraHtml += `<span class="ms-2 ps-2 border-start border-secondary d-flex flex-wrap align-items-center"><i class="fas fa-shipping-fast text-muted me-1" style="font-size:10px;"></i> ${costDisplay}${courierStr}</span>`;
                        }

                        extraHtml += `<span class="ms-2 ps-2 border-start border-secondary d-flex align-items-center"><i class="fas fa-box-open text-muted me-1" style="font-size:10px;"></i> ${sStats.count}</span>`;

                        let qtyDetails = [];
                        if (sStats.qtyCounts) {
                            let sortedKeys = Object.keys(sStats.qtyCounts).sort((a, b) => a - b);
                            sortedKeys.forEach(q => {
                                qtyDetails.push(`<span class="qty-filter" style="cursor:pointer; padding:1px 4px; border-radius:3px; transition:0.2s;" onclick="window.toggleQtyFilter(event, this, '${q}', '${safeGroupId}')">${q}x${sStats.qtyCounts[q]}</span>`);
                            });
                        }
                        let qtyStr = qtyDetails.length > 0 ? `<span style="font-size:8.5px; color:#64748b; font-weight:600; margin-left:4px;">(${qtyDetails.join(', ')})</span>` : '';
                        extraHtml += `<span class="ms-2 ps-2 border-start border-secondary d-flex align-items-center"><i class="fas fa-wine-bottle text-muted me-1" style="font-size:10px;"></i> ${sStats.bottles} ${qtyStr}</span>`;

                        extraHtml += cheruthenFilterChip(sStats.cheruthen, dateKey, safeGroupId);

                        let badgeStr = "";
                        if (sStats.D > 0) badgeStr += `<span class="text-primary fw-bold ms-1" style="font-size:10px;">(${sStats.D} D)</span>`;
                        if (sStats.C > 0) badgeStr += `<span class="text-success fw-bold ms-1" style="font-size:10px;">(${sStats.C} C)</span>`;
                        if (badgeStr !== "") {
                            extraHtml += `<span class="ms-2 ps-1 border-start border-secondary d-flex align-items-center">${badgeStr}</span>`;
                        }
                    }

                    let groupCbHtml = '';
                    if (dateKey === 'paid_new' || dateKey === 'paid_print' || dateKey === 'disp_track') {
                        groupCbHtml = `
                        <div class="form-check ms-3 mb-0 d-flex align-items-center" onclick="event.stopPropagation();">
                            <input class="form-check-input mt-0 group-cb-${safeGroupId}" type="checkbox" id="cb-${safeGroupId}" style="width:13px; height:13px; cursor:pointer; border-color: #64748b;" onclick="toggleGroup('${safeGroupId}', this.checked)">
                            <label class="form-check-label text-dark ms-1 fw-bold" for="cb-${safeGroupId}" style="font-size:10px; cursor:pointer; margin-top:2px;"></label>
                        </div>`;
                    }

                    appendCard(targetList, `<div class="col-12 sticky-date-wrapper" data-order-group="${safeGroupId}" style="top: 258px !important; margin-top: 0;"><div class="timeline-badge d-flex align-items-center flex-wrap">${dateLabel}${extraHtml} ${groupCbHtml}</div></div>`);
                    lastDateMap[dateKey] = dateLabel;
                }

                // കാർഡ് വരയ്ക്കുന്നു
                let isCompact = (dateKey === 'disp_track' && !firstDateFlags[dateKey]);
                appendCard(targetList,createCardHTML(d, i, type, status, isCompact, safeGroupId));

                // 🔥 FIX: വരച്ച കാർഡിന്റെ എണ്ണം കൃത്യമായ dateKey യിൽ കൂട്ടുന്നു
                htmlDrawCounts[dateKey]++;
                if (!createdToday) olderDrawCounts[dateKey] = (olderDrawCounts[dateKey] || 0) + 1;
            }
        }
    });

    for(const [target,parts] of cardFragments)target.insertAdjacentHTML('beforeend',parts.join(''));

    // 🔥 SMART LOAD MORE BUTTONS (Manual Click for History Tabs)
    const addSmartLoadBtn = (listElement, currentDrawn, totalAvailable, tabKey) => {
        currentDrawn = currentDrawn || 0;
        if (listElement && !['paid_new','paid_print'].includes(tabKey) && (totalAvailable > currentDrawn || hasOlderOrdersForTab(tabKey))) {
            let left = totalAvailable - currentDrawn;
            listElement.innerHTML += `
            <div class="text-center my-4 pb-4 w-100" id="loader-box-${tabKey}">
                <button onclick="loadMoreCards('${tabKey}')" class="btn btn-light rounded-pill px-4 py-2 shadow-sm fw-bold text-secondary" style="font-size:12px; border:1px solid #e2e8f0; transition:all 0.3s;">
                    <i class="fas fa-history me-1"></i> Load Older Orders${hasOlderOrdersForTab(tabKey) ? '' : ` (${left})`}
                </button>
            </div>`;
        }
    };

    // ഓരോ സബ്-ടാബുകൾക്കും ബട്ടൺ നൽകുന്നു
    addSmartLoadBtn(listNew, htmlDrawCounts['new'], subCounts.new, 'new');
    addSmartLoadBtn(listSent, htmlDrawCounts['sent'], subCounts.sent, 'sent');
    addSmartLoadBtn(listPaidNew, htmlDrawCounts['paid_new'], subCounts.paid_new, 'paid_new');
    addSmartLoadBtn(listPaidPrinted, htmlDrawCounts['paid_print'], subCounts.paid_print, 'paid_print');
    addSmartLoadBtn(listDispNew, htmlDrawCounts['disp_new'], subCounts.disp_new, 'disp_new');
    addSmartLoadBtn(listDispTracked, htmlDrawCounts['disp_track'], subCounts.disp_track, 'disp_track');

    // --- EMPTY UI LOGIC ---
    const getEmptyUI = (msg, subMsg, icon) => `
        <div class="text-center w-100 py-5 mt-3 fade-in d-flex flex-column align-items-center justify-content-center">
            <div style="width: 80px; height: 80px; background: #f8f9fa; border-radius: 50%; display: flex; align-items: center; justify-content: center; margin-bottom: 15px; border: 1px dashed #ced4da;">
                <i class="fas ${icon} text-secondary opacity-50" style="font-size: 35px;"></i>
            </div>
            <h6 class="fw-bold text-dark mb-1" style="font-size: 14px; letter-spacing: 0.5px;">${msg}</h6>
            <div class="text-muted small" style="font-size: 11px;">${subMsg}</div>
        </div>`;

    if (listNew && subCounts.new === 0 && !hasOlderOrdersForTab('new')) listNew.innerHTML += getEmptyUI('No New Orders', 'You have caught up with everything!', 'fa-box-open');
    if (listSent && subCounts.sent === 0 && !hasOlderOrdersForTab('sent')) listSent.innerHTML += getEmptyUI('No Sent Orders', 'All invoices are cleared.', 'fa-paper-plane');
    if (listPaidNew && subCounts.paid_new === 0) listPaidNew.innerHTML += getEmptyUI('No New Payments', 'Waiting for customers to pay.', 'fa-money-check-alt');
    if (listPaidPrinted && subCounts.paid_print === 0) listPaidPrinted.innerHTML += getEmptyUI('No Printed Labels', 'All labels are cleared.', 'fa-print');
    if (listDispNew && subCounts.disp_new === 0 && !hasOlderOrdersForTab('disp_new')) listDispNew.innerHTML += getEmptyUI('No Dispatched Orders', 'Waiting to add tracking IDs.', 'fa-shipping-fast');
    if (listDispTracked && subCounts.disp_track === 0 && !hasOlderOrdersForTab('disp_track')) listDispTracked.innerHTML += getEmptyUI('No Tracked Orders', 'No orders in transit right now.', 'fa-route');

    // --- STICKY HEADER LOGIC ---
    const populateStickyHeader = (id, oCount, cTotal, sStats) => {
        let el = document.getElementById(`sticky-header-${id}`);
        if (!el) return;

        if (oCount === 0) {
            el.style.display = 'none';
            return;
        }

        let bCount = 0;
        let cheruthenCount = {};
        let totalTabCost = 0;
        let qStats = {};
        let oStats = {};
        let cStats = {};

        orders.forEach(o => {
            let info = getOrderInfo(o);
            let status = info.status;

            let s = String(o.state || '').toUpperCase().trim();
            let stateKey = null;
            if (s && s !== 'KERALA') {
                if (s.includes('LAK')) stateKey = 'lak';
                else if (s.includes('KARN')) stateKey = 'kar';
                else if (s.includes('TAMIL') || s.includes('TN')) stateKey = 'tn';
                else stateKey = 'other';
            }
            if (window.activeStateFilter) {
                let isMatch = false;
                if (window.activeStateFilter === 'KL' && (!stateKey)) isMatch = true;
                else if (window.activeStateFilter === 'KA' && stateKey === 'kar') isMatch = true;
                else if (window.activeStateFilter === 'TN' && stateKey === 'tn') isMatch = true;
                else if (window.activeStateFilter === 'LD' && stateKey === 'lak') isMatch = true;
                else if (window.activeStateFilter === 'OTHER' && stateKey === 'other') isMatch = true;
                if (!isMatch) return;
            }

            let meta = getMetaStatus(o.adminMeta, status);
            let isTracked = o.tracking || meta.isTracked;
            let isMatchTab = false;

            if (id === 'new' && status === 'Pending') isMatchTab = true;
            else if (id === 'sent' && status === 'Sent') isMatchTab = true;
            else if (id === 'paid_new' && status === 'Paid' && !meta.isPrinted) isMatchTab = true;
            else if (id === 'paid_print' && status === 'Paid' && meta.isPrinted) isMatchTab = true;
            else if (id === 'disp_new' && status === 'Dispatched' && !isTracked) isMatchTab = true;
            else if (id === 'disp_track' && status === 'Dispatched' && isTracked) isMatchTab = true;

            if (isMatchTab) {
                if (orderHasCheruthen(o)) addCheruthenPacks(cheruthenCount, o);
                let qty = parseInt(o.quantity) || parseInt(o.Quantity) || 1;
                bCount += qty;
                qStats[qty] = (qStats[qty] || 0) + 1;

                let currentPhone = String(o.phone || '').replace(/[^0-9]/g, '');
                if (currentPhone.length > 10) currentPhone = currentPhone.slice(-10);
                let localOrders = 1;
                if(currentPhone)localOrders=localOrderCounts.get(currentPhone)||0;
                let serverOrders = parseInt(o.Total_Orders || o.total_orders) || 0;
                let tOrds = Math.max(localOrders, serverOrders);
                if (tOrds === 0) tOrds = 1;
                oStats[tOrds] = (oStats[tOrds] || 0) + 1;

                let rawP = String(o.provider || o.Courier_Provider || 'Other').trim();
                let shortP = rawP.replace(/Courier|Couriers|Logistics/ig, '').trim();
                if (shortP.length > 12) shortP = shortP.substring(0, 10) + '..';
                if (!shortP) shortP = 'Other';

                let actualC = parseFloat(o.Actual_Courier_Cost) || parseFloat(o.actualCourierCost) || 0;
                let totalC = parseFloat(o.Courier_Charge) || 0;
                if (totalC <= 0) totalC = getCourierRate(o.state, o.provider || o.Courier_Provider, qty);
                if (actualC <= 0) actualC = getBaseCourierRate(o.state || o.State, o.provider || o.Courier_Provider, qty);
                if (rawP.toUpperCase() === 'DIRECT') actualC = totalC;

                if (!cStats[shortP]) cStats[shortP] = { count: 0, cost: 0 };
                cStats[shortP].count++;
                cStats[shortP].cost += actualC;
                totalTabCost += actualC;
            }
        });

        let qtyDetails = [];
        Object.keys(qStats).sort((a, b) => a - b).forEach(q => {
            qtyDetails.push(`<span class="qty-filter" style="cursor:pointer; padding:1px 4px; border-radius:3px; transition:0.2s;" onclick="window.toggleTabQtyFilter(event, this, '${q}')"><span style="color:#16a34a; font-weight:900; font-size:10px;">${q}</span> Btl x ${qStats[q]}</span>`);
        });
        let qtyStr = qtyDetails.length > 0 ? `<span style="font-size:9.5px; color:#64748b; font-weight:600; margin-left:4px;">(${qtyDetails.join(', ')})</span>` : '';

        let ordDetails = [];
        Object.keys(oStats).sort((a, b) => a - b).forEach(ord => {
            ordDetails.push(`<span class="ord-filter" style="cursor:pointer; padding:1px 4px; border-radius:3px; transition:0.2s;" onclick="window.toggleTabOrdFilter(event, this, '${ord}')"><span style="color:#0284c7; font-weight:900; font-size:10px;">${ord}</span> Ord x ${oStats[ord]}</span>`);
        });
        let ordStr = ordDetails.length > 0 ? `<span style="font-size:9.5px; color:#64748b; font-weight:600; margin-left:4px;">(${ordDetails.join(', ')})</span>` : '';

        let courierDetails = [];
        for (let p in cStats) {
            courierDetails.push(`<span class="courier-filter" style="cursor:pointer; padding:1px 4px; border-radius:3px; transition:0.2s;" onclick="window.toggleTabCourierFilter(event, this, '${p}')">${p} ${cStats[p].count}: ${courierCostText(cStats[p].cost)}</span>`);
        }
        let courierStr = courierDetails.length > 0 ? `<span class="ms-1" style="font-size:8.5px; color:#64748b; font-weight:600; letter-spacing:0; line-height:1;">(${courierDetails.join(', ')})</span>` : '';

        let cHtml = totalTabCost > 0 ? `<span class="text-danger fw-bold ms-1" style="font-size:10px; letter-spacing:-0.5px;"><i class="fas fa-truck"></i> ₹${courierCostText(totalTabCost)} ${courierStr}</span>` : '';

        let klCount = oCount - (sStats.tn + sStats.kar + sStats.lak + sStats.other);
        if (klCount < 0) klCount = 0;
        let colorLak = '#0dcaf0'; let colorKar = '#d97706'; let colorTn = '#5d4037'; let colorKl = '#198754';
        let filterActive = window.activeStateFilter ? true : false;
        let getOp = (stateCode) => {
            if (!filterActive) return "opacity: 1; cursor:pointer;";
            return window.activeStateFilter === stateCode ? "opacity: 1; cursor:pointer; border: 2px solid #000; transform: scale(1.15);" : "opacity: 0.3; cursor:pointer;";
        };
        let clearBtn = filterActive ? `<span class="badge bg-danger shadow-sm ms-1" style="cursor:pointer; font-size:9px; padding:4px 6px;" onclick="toggleStateFilter(null)"><i class="fas fa-times"></i></span>` : '';

        let statesHtml = '';
        if (klCount > 0) statesHtml += `<span class="badge rounded-circle text-white shadow-sm d-flex align-items-center justify-content-center" style="background:${colorKl}; font-size:9px; width:18px; height:18px; padding:0; ${getOp('KL')} transition:0.2s;" onclick="toggleStateFilter('KL')" title="Kerala">${klCount}</span>`;
        if (sStats.lak > 0) statesHtml += `<span class="badge rounded-circle text-white shadow-sm d-flex align-items-center justify-content-center" style="background:${colorLak}; font-size:9px; width:18px; height:18px; padding:0; ${getOp('LD')} transition:0.2s;" onclick="toggleStateFilter('LD')" title="Lakshadweep">${sStats.lak}</span>`;
        if (sStats.kar > 0) statesHtml += `<span class="badge rounded-circle text-white shadow-sm d-flex align-items-center justify-content-center" style="background:${colorKar}; font-size:9px; width:18px; height:18px; padding:0; ${getOp('KA')} transition:0.2s;" onclick="toggleStateFilter('KA')" title="Karnataka">${sStats.kar}</span>`;
        if (sStats.tn > 0) statesHtml += `<span class="badge rounded-circle text-white shadow-sm d-flex align-items-center justify-content-center" style="background:${colorTn}; font-size:9px; width:18px; height:18px; padding:0; ${getOp('TN')} transition:0.2s;" onclick="toggleStateFilter('TN')" title="Tamilnadu">${sStats.tn}</span>`;
        if (sStats.other > 0) statesHtml += `<span class="badge rounded-circle text-white bg-secondary shadow-sm d-flex align-items-center justify-content-center" style="font-size:9px; width:18px; height:18px; padding:0; ${getOp('OTHER')} transition:0.2s;" onclick="toggleStateFilter('OTHER')" title="Other States">${sStats.other}</span>`;
        statesHtml += clearBtn;

        el.style.display = 'flex';
        el.className = "sticky-top shadow border border-secondary border-opacity-25 d-flex flex-wrap justify-content-between align-items-center px-2 py-2 mx-auto mt-2 mb-3";
        el.style.top = "176px";
        el.style.width = "calc(100% - 10px)";
        el.style.borderRadius = "12px";
        el.style.zIndex = "1010";
        el.style.background = "rgba(255, 255, 255, 0.95)";
        el.style.backdropFilter = "blur(8px)";
        el.style.marginLeft = "auto";
        el.style.marginRight = "auto";

        el.innerHTML = `
            <div class="d-flex align-items-center flex-wrap gap-2 w-100 mb-1">
                <span class="fw-bold text-dark d-flex align-items-center" style="font-size:11px;">
                    <i class="fas fa-shopping-bag text-primary me-1" style="font-size:10px;"></i>${oCount} ${ordStr}
                </span>
                <span class="fw-bold text-dark d-flex align-items-center" style="font-size:11px;">
                    <i class="fas fa-wine-bottle text-success me-1" style="font-size:10px;"></i>${bCount} ${qtyStr}
                </span>
                ${cHtml}
                ${cheruthenFilterChip(cheruthenCount, id)}
            </div>
            <div class="d-flex align-items-center gap-1 w-100 justify-content-end">
                ${statesHtml}
            </div>
        `;
    };

    populateStickyHeader('new', subCounts.new, 0, stateStats.new);
    populateStickyHeader('sent', subCounts.sent, 0, stateStats.sent);
    populateStickyHeader('paid_new', subCounts.paid_new, tabCourierTotal.paid_new, stateStats.paid_new);
    populateStickyHeader('paid_print', subCounts.paid_print, tabCourierTotal.paid_print, stateStats.paid_print);
    populateStickyHeader('disp_new', subCounts.disp_new, tabCourierTotal.disp_new, stateStats.disp_new);
    populateStickyHeader('disp_track', subCounts.disp_track, tabCourierTotal.disp_track, stateStats.disp_track);
    window.applyCheruthenFilter();

    updateBadgeUI('count-pending', counts.pending, btlCounts.pending);
    updateBadgeUI('count-paid', counts.paid, btlCounts.paid);
    updateBadgeUI('count-dispatched', counts.dispatched, btlCounts.dispatched);

    const setBadge = (id, val) => {
        if (document.getElementById(id)) {
            document.getElementById(id).innerText = val;
        }
    };

    setBadge('badge-sub-new', subCounts.new);
    setBadge('badge-sub-sent', subCounts.sent);
    setBadge('badge-paid-new', subCounts.paid_new);
    setBadge('badge-paid-printed', subCounts.paid_print);
    setBadge('badge-disp-new', subCounts.disp_new);
    setBadge('badge-disp-tracked', subCounts.disp_track);

    let tabPending = document.getElementById('count-pending') ? document.getElementById('count-pending').closest('.nav-link') : null;
    let tabPaid = document.getElementById('count-paid') ? document.getElementById('count-paid').closest('.nav-link') : null;
    let tabDisp = document.getElementById('count-dispatched') ? document.getElementById('count-dispatched').closest('.nav-link') : null;

    const setTabDot = (tab, condition, colorClass) => {
        if (!tab) return;
        tab.style.removeProperty('background-color');
        tab.style.removeProperty('color');

        $(tab).css('position', 'relative');
        $(tab).find('.nav-dot').remove();

        if (condition) {
            $(tab).append(`<span class="nav-dot ${colorClass}"></span>`);
        }
    };

    setTabDot(tabPending, subCounts.new > 0, 'warning');

    if (subCounts.paid_new > 0) {
        setTabDot(tabPaid, true, 'danger');
    } else if (subCounts.paid_print > 0) {
        setTabDot(tabPaid, true, 'dark-danger');
    } else {
        setTabDot(tabPaid, false, '');
    }

    setTabDot(tabDisp, subCounts.disp_new > 0, 'primary');

    updateSyncButtonUI();
    checkSelectAllStatus();
    if (typeof updateBalanceUI === 'function') updateBalanceUI(); // 🔥 കാർഡുകൾ ലോഡ് ആകുമ്പോൾ ഈ ലൈൻ വർക്ക് ആയാൽ മാത്രമേ '?' മാറി എണ്ണം വരൂ!

    let savedScroll = localStorage.getItem('lastScrollPosition');
    if (savedScroll && parseInt(savedScroll) > 0) {
        setTimeout(() => { window.scrollTo(0, parseInt(savedScroll)); }, 100);
    }

    if (typeof updatePrintPrediction === 'function') updatePrintPrediction();
}

function updateBadgeUI(elementId, orderCount, bottleCount) {
    const el = document.getElementById(elementId);
    if (el) {
        el.innerText = orderCount;
        let btlId = elementId + '-btl';
        let btlEl = document.getElementById(btlId);
        if (!btlEl) {
            btlEl = document.createElement('span');
            btlEl.id = btlId;
            btlEl.className = "badge bg-primary ms-1 rounded-pill text-white";
            btlEl.style.fontSize = "10px"; btlEl.style.fontWeight = "700";
            el.insertAdjacentElement('afterend', btlEl);
        }
        btlEl.innerHTML = `<i class="fas fa-wine-bottle" style="color:#98b9ff;"></i> ${bottleCount}`;
    }
}

// 🔥 FIXED: createCardHTML (With UI Text Format Fix)
function buildCustomerStats(orders) {
    const stats = new Map();
    orders.forEach(o => {
        let phone = String(o.phone || o.Phone || '').replace(/[^0-9]/g, '').slice(-10);
        const status = String(o.Status || o.status || 'Pending').trim();
        if (!phone || ['Refunded', 'Archive', 'Cancelled'].includes(status)) return;
        const entry = stats.get(phone) || { orders: 0, bottles: 0 };
        entry.orders++;
        entry.bottles += parseInt(o.quantity) || parseInt(o.Quantity) || 1;
        stats.set(phone, entry);
    });
    return stats;
}

function createCardHTML(d, index, type, currentStatus, isCompact = false, groupId = '', customerStats = null) {
    d=window.KafakAddress?.normalize(d)||d;

    let priceInfo = calculatePriceInfo(d, d.quantity, d.state, d.provider || d.Courier_Provider);

    // Override Auto-Calculation and UI Format for Direct Delivery
    if (d.adminMeta && d.adminMeta.includes('DDelivery')) {
        let match = d.adminMeta.match(/DDelivery([a-zA-Z]+)_(\d+)/);
        if (match) {
            let charge = parseInt(match[2]) || 0;
            let qty = parseInt(d.quantity) || parseInt(d.Quantity) || 1;
            let standardPrice = (typeof courierRates !== 'undefined' && courierRates.prices && courierRates.prices[qty]) ? Number(courierRates.prices[qty]) : (qty * 650);

            d.provider = 'Direct';
            d.Courier_Provider = 'Direct';
            d.Courier_Charge = charge;
            d.Grand_Total = standardPrice + charge;
            d.grandTotal = standardPrice + charge;

            // 🔥 USER REQUESTED TEXT FORMAT FIX
            priceInfo.breakdownText = `<span class="text-muted" style="font-size:9px; margin-right:4px;">(${standardPrice} + ${charge})</span> ₹${standardPrice + charge}/-`;
            priceInfo.total = `₹${standardPrice + charge}/-`;
        }
    }

    let buttons = '';
    let logicType = type;
    if (type === 'search') {
        if (currentStatus === 'Pending' || currentStatus === 'Sent') logicType = 'pending';
        else if (currentStatus === 'Paid') logicType = 'paid';
        else if (currentStatus === 'Dispatched') logicType = 'dispatched';
    }

    let safe = (val) => String(val || '').toUpperCase();
    let dateObj = parseOrderDate(d.timestamp || d.Date || d.date);
    let formattedDate = KafakDates.format(dateObj);

    let totalOrders = 0;
    let totalBottles = 0;

    let currentPhone = String(d.phone || d.Phone || '').replace(/[^0-9]/g, '');
    if (currentPhone.length > 10) currentPhone = currentPhone.slice(-10);

    if (currentPhone && typeof allOrders !== 'undefined') {
        const history = (customerStats || buildCustomerStats(allOrders)).get(currentPhone);
        let localOrders = history ? history.orders : 0;
        let localBottles = history ? history.bottles : 0;

        let serverOrders = parseInt(d.Total_Orders || d.total_orders) || 0;
        let serverBottles = parseInt(d.Total_Bottles || d.total_bottles) || 0;

        totalOrders = Math.max(localOrders, serverOrders);
        totalBottles = Math.max(localBottles, serverBottles);
    } else {
        totalOrders = parseInt(d.Total_Orders || d.total_orders) || 1;
        totalBottles = parseInt(d.Total_Bottles || d.total_bottles) || (parseInt(d.quantity) || 1);
    }

    if (totalOrders === 0) totalOrders = 1;
    if (totalBottles === 0) totalBottles = parseInt(d.quantity) || 1;

    if (isCompact) {
        let phoneDisplay = d.phone ? String(d.phone || '').replace(/[^0-9]/g, '').slice(-10) : '';
        return `
        <div class="col-12 col-md-6 col-lg-6 card-lazy-enter" data-card-cheruthen="${orderHasCheruthen(d)?1:0}" data-card-group="${groupId}" data-card-courier="${d.provider || d.Courier_Provider || ''}" data-card-qty="${d.quantity || 1}">
            <div class="order-card p-0 shadow-sm border-0 mb-2" style="border-radius:10px; overflow:hidden;">
                <div class="d-flex align-items-center justify-content-between p-3 bg-white" 
                     onclick="toggleCardUI(this.parentElement)" 
                     style="cursor:pointer; border:1px solid #eee; border-radius:10px;">
                    <div class="d-flex align-items-center gap-2 overflow-hidden">
                         <span class="badge bg-light text-secondary border" style="font-size:10px; font-weight:700;">${d.orderid.slice(-4)}</span>
                         <div class="fw-bold text-dark text-truncate" style="font-size:13px;">${safe(d.name)}</div>
                         <div class="text-muted small" style="font-size:11px;"><i class="fas fa-phone-alt ms-1 me-1" style="font-size:9px;"></i>${phoneDisplay}</div>
                    </div>
                    <i class="fas fa-chevron-down text-muted small transition-icon"></i>
                </div>
                <div class="full-card-content bg-white border-top p-3" style="display:none;">
                    ${createCardHTML(d, index, type, currentStatus, false)} 
                </div>
            </div>
        </div>`;
    }

    let statusColor = 'secondary';
    if (currentStatus === 'Pending') statusColor = 'warning text-dark';
    if (currentStatus === 'Sent') statusColor = 'primary';
    if (currentStatus === 'Paid') statusColor = 'success';
    if (currentStatus === 'Refunded') statusColor = 'danger';
    if (currentStatus === 'Dispatched') statusColor = 'info text-dark';

    let langBadge = d.language ? `<span class="badge rounded-pill border ms-1 text-secondary" style="font-size:9px; background:#f8f9fa;">${d.language.toUpperCase()}</span>` : '';

    let meta = getMetaStatus(d.adminMeta, currentStatus);
    let metaBadges = '';
    if (meta.isPrinted) metaBadges += `<span class="dot-indicator brown" title="Printed"></span>`;
    if (meta.isTracked) metaBadges += `<span class="dot-indicator blue" title="Tracked"></span>`;

    let resendBadge = '';
    let oldTrackingInfo = '';

    if (meta.isResend) {
        resendBadge = `<span class="badge bg-danger ms-1 shadow-sm" style="font-size:9px; border-radius:6px;" title="This order was returned and is being resent"><i class="fas fa-reply-all me-1"></i>RESEND</span>`;
    }
    let rankBadge = '';
    if (['Paid', 'Dispatched'].includes(currentStatus) && window.paidRankMap && window.paidRankMap[d.orderid]) {
        rankBadge = `<span class="badge rounded-pill bg-warning text-dark border border-dark shadow-sm" style="font-size:11px; margin-right:4px; font-weight:800;">#${window.paidRankMap[d.orderid]}</span>`;
    }

    let fraudAlertHtml = '';
    // 🔥 NEW FIXED: Cross Linking Alert UI (Supports Multiple Orders & Full IDs)
    if (currentStatus === 'Pending' || currentStatus === 'Sent' || currentStatus === 'Paid') {
        let linkData = checkCrossLinking(d);
        if (linkData) {
            // ഒന്നിലധികം ഓർഡറുകൾ ഉണ്ടെങ്കിൽ (linkData.orders) അതെടുക്കുന്നു, അല്ലെങ്കിൽ സിംഗിൾ ഓർഡർ എടുക്കുന്നു
            let linkedOrders = linkData.orders ? linkData.orders : (linkData.order ? [linkData.order] : []);
            let matchedNum = linkData.matchedNum;

            if (linkedOrders.length > 0) {
                let orderIds = [];
                let dates = [];
                let statuses = [];
                let linkContacts = {};
                let isPaidFound = false;

                const cleanNumLinked = (n) => String(n || '').replace(/[^0-9]/g, '');
                const addLinkedContact = (type, num) => {
                    let clNum = cleanNumLinked(num);
                    if (clNum && clNum.length >= 10) {
                        if (!linkContacts[clNum]) linkContacts[clNum] = [];
                        // ഒരേ ഐക്കൺ രണ്ടുതവണ വരാതിരിക്കാൻ
                        if (!linkContacts[clNum].includes(type)) linkContacts[clNum].push(type);
                    }
                };

                // എല്ലാ ഓർഡറുകളുടെയും ഡാറ്റ എടുക്കുന്നു
                linkedOrders.forEach(linkedOrder => {
                    // പൂർണ്ണമായ ഓർഡർ ഐഡി (Full ID)
                    if (linkedOrder.orderid) {
                        orderIds.push(`<span class="text-dark fw-bold font-monospace">${linkedOrder.orderid}</span>`);
                    }

                    // തീയതി
                    if (linkedOrder.timestamp) {
                        let lDate = KafakDates.parse(linkedOrder.timestamp);
                        if (isNaN(lDate.getTime()) && typeof parseOrderDate === 'function') lDate = parseOrderDate(linkedOrder.timestamp);
                        if (!isNaN(lDate.getTime())) {
                            dates.push(KafakDates.format(lDate));
                        }
                    }

                    // സ്റ്റാറ്റസ്
                    let st = String(linkedOrder.Status || 'Pending');
                    let displaySt = st.charAt(0).toUpperCase() + st.slice(1);
                    if (displaySt === 'Paid') isPaidFound = true;

                    let colorClass = 'text-secondary';
                    if (['Paid', 'Delivered', 'Completed'].includes(displaySt)) colorClass = 'text-success';
                    else if (displaySt === 'Pending') colorClass = 'text-warning text-dark';
                    else if (displaySt === 'Dispatched') colorClass = 'text-info text-dark';

                    statuses.push(`<span class="fw-bold ${colorClass}">${displaySt}</span>`);

                    // കോൺടാക്റ്റ് വിവരങ്ങൾ
                    addLinkedContact('<i class="fas fa-phone-alt text-primary" title="Phone"></i>', linkedOrder.phone);
                    addLinkedContact('<i class="fab fa-whatsapp text-success" title="WhatsApp"></i>', linkedOrder.whatsapp);
                    addLinkedContact('<i class="fas fa-phone-square text-secondary" title="Alt Phone"></i>', linkedOrder.altphone);
                    if (linkedOrder.paidNum) {
                        addLinkedContact('<i class="fas fa-money-bill-wave text-success" title="Paid Num"></i>', linkedOrder.paidNum);
                    }
                });

                // ഒരെണ്ണമെങ്കിലും 'Paid' ആണെങ്കിൽ അലർട്ട് ചുവപ്പായി കാണിക്കാൻ
                let linkColor = isPaidFound ? 'danger' : 'warning';
                let linkIcon = isPaidFound ? 'exclamation-triangle' : 'link';
                let titleName = linkedOrders[0].name || 'Unknown';

                // ഫോൺ നമ്പറുകൾക്കായുള്ള റേഡിയോ ബട്ടൺ
                let radioHtml = '';
                let isFirstRadio = true;
                for (let num in linkContacts) {
                    let icons = linkContacts[num].join('<span style="margin-left:3px;"></span>');
                    let checkedStr = isFirstRadio ? 'checked' : '';
                    radioHtml += `
                <label class="d-flex align-items-center me-3 mb-1" style="cursor:pointer; font-size:11px;" onclick="event.stopPropagation();">
                    <input type="radio" name="link_wa_${d.orderid}" value="${num}" ${checkedStr} class="me-1" style="margin:0; cursor:pointer; transform: scale(0.9);">
                    ${icons} <span class="fw-bold ms-1 text-dark">${num.slice(-10)}</span>
                </label>`;
                    isFirstRadio = false;
                }

                let linkWaBtn = `<button type="button" class="btn btn-sm btn-success py-0 px-2 shadow-sm ms-auto d-flex align-items-center" style="font-size:10px; height:24px; border-radius:6px;" onclick="event.stopPropagation(); let sel = document.querySelector('input[name=\\'link_wa_${d.orderid}\\']:checked'); if(sel){ let v = sel.value; if(v.length===10) v='91'+v; window.open('https://wa.me/'+v, '_blank'); }"><i class="fab fa-whatsapp me-1" style="font-size:12px;"></i> WA</button>`;

                fraudAlertHtml = `
            <div class="alert alert-${linkColor} p-2 mb-3 mt-1 shadow-sm border-${linkColor}" style="border-radius:10px; border-width: 2px;" onclick="event.stopPropagation();">
                <div class="d-flex justify-content-between align-items-start mb-1">
                    <div style="font-size:11px; font-weight:800; color:#b91c1c;">
                        <i class="fas fa-${linkIcon}"></i> Linked: ${titleName}
                    </div>
                </div>
                
                <div class="d-flex flex-column gap-1 mt-1 mb-2 pb-2" style="border-bottom: 1px solid rgba(0,0,0,0.05); font-size:10px; color:#555;">
                    <div><span class="text-muted">Order IDs:</span> ${orderIds.join(', ')}</div>
                    <div><span class="text-muted">Statuses:</span> ${statuses.join(', ')}</div>
                    ${dates.length > 0 ? `<div><span class="text-muted">Dates:</span> ${dates.join(', ')}</div>` : ''}
                    
                    <div class="mt-1">
                        <div onclick="event.stopPropagation(); document.getElementById('searchInput').value='${matchedNum}'; filterOrders();" 
                             style="cursor:pointer; background:#e0f2fe; color:#0284c7; padding:3px 8px; border-radius:4px; border:1px solid #bae6fd; font-weight: bold; display:inline-block;" title="Search Linked Number">
                             <i class="fas fa-search" style="font-size:10px;"></i> Search Linked Number
                        </div>
                    </div>
                </div>
                
                <div class="d-flex align-items-center flex-wrap" style="background:rgba(255,255,255,0.7); padding:6px; border-radius:6px; border:1px solid rgba(0,0,0,0.05);">
                    <div class="d-flex flex-wrap align-items-center flex-grow-1">
                        ${radioHtml}
                    </div>
                    ${linkWaBtn}
                </div>
            </div>`;
            }
        }
    }


    let headerLeft = `
        <div class="d-flex align-items-center flex-wrap gap-2">
            ${rankBadge} 
            <span class="badge rounded-pill bg-dark d-flex align-items-center shadow-sm" 
                  style="font-size:11px; cursor:pointer; padding: 4px 10px;" 
                  onclick="event.stopPropagation(); copyToClipboard('${d.orderid}')" 
                  title="Click to Copy ID">
                ${d.orderid} <i class="far fa-copy ms-2" style="opacity:0.7; font-size:12px;"></i>
            </span>
            ${metaBadges} 
            ${resendBadge} 
            <span class="badge rounded-pill bg-${statusColor}" style="font-size:10px;">${currentStatus}</span>
            ${langBadge}
        </div>`;

    let menuItems = '';
    menuItems += `<li><a class="dropdown-item py-2 fw-bold text-dark d-flex align-items-center" href="order.html?oid=${d.orderid}" target="_blank" onclick="event.stopPropagation();"><i class="fas fa-pen text-primary me-2" style="width:16px; text-align:center;"></i> Edit Order</a></li>`;
    menuItems += `<li><a class="dropdown-item py-2 fw-bold text-dark d-flex align-items-center" href="#" onclick="event.stopPropagation(); printSingle(${index});"><i class="fas fa-print text-secondary me-2" style="width:16px; text-align:center;"></i> Print Label</a></li>`;

    menuItems += `<li><a class="dropdown-item py-2 fw-bold text-dark d-flex align-items-center" href="#" onclick="event.preventDefault(); event.stopPropagation(); sendWA(${index}, '${type}');"><i class="fab fa-whatsapp text-success me-2" style="width:16px; text-align:center;"></i> Send Confirm</a></li>`;

    if (logicType === 'paid') {
        menuItems += `<li><a class="dropdown-item py-2 fw-bold text-dark d-flex align-items-center" href="#" onclick="event.stopPropagation(); sendPaymentWA('${d.orderid}', ${index}, '${type}');"><i class="fab fa-whatsapp text-success me-2" style="width:16px; text-align:center;"></i> Send Receipt</a></li>`;
    }

    if (logicType === 'dispatched') {
        let isTrackedCard = (d.tracking || meta.isTracked);
        let revertFn = isTrackedCard ? `revertToDispatched('${d.orderid}')` : `revertToPrinted('${d.orderid}')`;
        menuItems += `<li><a class="dropdown-item py-2 fw-bold text-dark d-flex align-items-center" href="#" onclick="event.stopPropagation(); ${revertFn};"><i class="fas fa-history text-warning me-2" style="width:16px; text-align:center;"></i> Revert Status</a></li>`;
    } else if (logicType === 'paid') {
        let revertFn = meta.isPrinted ? `confirmUnprint('${d.orderid}')` : `updateOrder('${d.orderid}', 'Sent')`;
        menuItems += `<li><a class="dropdown-item py-2 fw-bold text-dark d-flex align-items-center" href="#" onclick="event.stopPropagation(); ${revertFn};"><i class="fas fa-history text-warning me-2" style="width:16px; text-align:center;"></i> Revert Status</a></li>`;
    }

    if (currentStatus === 'Sent' || currentStatus === 'Pending') {
        menuItems += `<li><hr class="dropdown-divider m-1"></li>`;
        menuItems += `<li><a class="dropdown-item py-2 fw-bold text-dark d-flex align-items-center" href="#" onclick="event.stopPropagation(); archiveOrder('${d.orderid}');"><i class="fas fa-archive text-secondary me-2" style="width:16px; text-align:center;"></i> Archive Order</a></li>`;
    }

    if (currentStatus === 'Dispatched' || currentStatus === 'Delivered' || currentStatus === 'Completed') {
        menuItems += `<li><a class="dropdown-item py-2 fw-bold text-dark d-flex align-items-center" href="#" onclick="event.stopPropagation(); handleResendOrder('${d.orderid}', ${index});"><i class="fas fa-reply-all me-2 text-warning" style="width:16px; text-align:center;"></i> Resend / Return</a></li>`;
    }

    if (currentStatus !== 'Refunded' && currentStatus !== 'Completed') {
        if (currentStatus !== 'Sent' && currentStatus !== 'Pending') {
            menuItems += `<li><hr class="dropdown-divider m-1"></li>`;
        }
        menuItems += `<li><a class="dropdown-item py-2 fw-bold text-danger d-flex align-items-center" href="#" id="ref-btn-${d.orderid}" onclick="event.stopPropagation(); handleRefundToggle('${d.orderid}', ${index});"><i class="fas fa-undo-alt me-2" style="width:16px; text-align:center;"></i> Issue Refund</a></li>`;
    }

    let topActions = `
    <div class="dropdown" onclick="event.stopPropagation();">
        <button class="btn btn-sm btn-light border border-secondary border-opacity-25 rounded-circle shadow-sm d-flex align-items-center justify-content-center" type="button" data-bs-toggle="dropdown" aria-expanded="false" style="width:32px; height:32px; background:#f8f9fa;">
            <i class="fas fa-ellipsis-v text-secondary"></i>
        </button>
        <ul class="dropdown-menu dropdown-menu-end shadow-lg border-0" style="font-size:12px; border-radius:12px; min-width: 170px; z-index: 1050; margin-top:5px;">
            ${menuItems}
        </ul>
    </div>`;

    let paidTimeHTML = '';
    if (['Paid', 'Dispatched', 'Delivered', 'Completed'].includes(currentStatus) && d.paidDate) {
        let pDate = KafakDates.format(KafakDates.parse(d.paidDate));
        paidTimeHTML = `<div class="mb-2 px-2 py-1 bg-success bg-opacity-10 border border-success border-opacity-25 rounded small text-success fw-bold" style="font-size:11px; display:inline-block; clear:both;"><i class="fas fa-check-circle me-1"></i> Paid on: ${pDate}</div>`;
    }

    const preferredContact=KafakBusinessOrder.contact(d);
    let uniqueContacts = new Map();
    const cleanNum = (n) => String(n || '').replace(/[^0-9]/g, '');
    if (d.whatsapp) uniqueContacts.set(cleanNum(d.whatsapp), { val: d.whatsapp, label: `📲 WA: ${d.whatsapp}`, type: 'whatsapp' });
    if (d.phone && !uniqueContacts.has(cleanNum(d.phone))) uniqueContacts.set(cleanNum(d.phone), { val: d.phone, label: `📞 PH: ${d.phone}`, type: 'phone' });
    if (d.altphone && !uniqueContacts.has(cleanNum(d.altphone))) uniqueContacts.set(cleanNum(d.altphone), { val: d.altphone, label: `☎️ ALT: ${d.altphone}`, type: 'alt' });
    if (d.paidNum && !uniqueContacts.has(cleanNum(d.paidNum))) uniqueContacts.set(cleanNum(d.paidNum), { val: d.paidNum, label: `💰 PAID: ${d.paidNum}`, type: 'paid' });

    let opts = '';
    let selType = preferredContact.type;

    uniqueContacts.forEach((v, k) => {
        let isSelected = (cleanNum(v.val) === cleanNum(preferredContact.number)) ? 'selected' : '';
        let code = (v.type === 'whatsapp') ? 'W' : (v.type === 'alt' ? 'A' : (v.type === 'paid' ? 'G' : 'M'));
        opts += `<option value="${code}" ${isSelected}>${v.label}</option>`;
    });

    let waSelectorHTML = `
    <div class="mt-2 mb-2 d-flex gap-1" onclick="highlightCard(this)">
        <div class="d-flex align-items-center gap-1 flex-grow-1">
            <select id="wa-select-${type}-${index}" 
                onchange="updateAdminMeta('${d.orderid}', 'contact', this.value);" 
                class="form-select form-select-sm shadow-none border-secondary text-secondary" 
                style="font-size:11px; font-weight:700; padding:4px 25px 4px 8px;">${opts}</select>
            
            <button class="btn btn-sm btn-light border text-primary px-2 py-1 shadow-sm" onclick="openPhoneEditModal('${d.orderid}')" title="Edit Numbers" style="border-radius: 5px;">
                <i class="fas fa-edit"></i>
            </button>
        </div>
        <button class="btn btn-sm btn-success px-3" onclick="openSimpleWA(${index}, this, '${type}')" title="Open WhatsApp Chat" style="border-radius: 5px;"><i class="fab fa-whatsapp fs-6"></i></button>
    </div>`;

    let contactMap = {};
    const addVisualContact = (iconType, number) => {
        if (!number) return;
        let numStr = String(number).trim();
        if (!contactMap[numStr]) contactMap[numStr] = [];
        let iconHTML = '';
        if (iconType === 'phone') iconHTML = '<i class="fas fa-phone-alt text-primary" title="Phone"></i>';
        if (iconType === 'wa') iconHTML = '<i class="fab fa-whatsapp text-success" style="font-weight:900;" title="WhatsApp"></i>';
        if (iconType === 'alt') iconHTML = '<i class="fas fa-phone-square text-secondary" title="Alt"></i>';
        if (iconType === 'paid') iconHTML = '<i class="fas fa-money-bill-wave text-success" title="Paid By"></i>';
        if (!contactMap[numStr].includes(iconHTML)) contactMap[numStr].push(iconHTML);
    };
    addVisualContact('phone', d.phone);
    addVisualContact('wa', d.whatsapp);
    addVisualContact('alt', d.altphone);
    if (d.paidNum) addVisualContact('paid', d.paidNum);

    let contactHTMLParts = [];
    for (let num in contactMap) {
        let iconsStr = contactMap[num].join('<span style="margin-left:4px;"></span>');
        contactHTMLParts.push(`<span style="white-space:nowrap;">${iconsStr} <span class="fw-bold text-dark ms-1" style="font-size:11px;">${num}</span></span>`);
    }
    let contactLine = contactHTMLParts.join('<span class="mx-2 text-muted" style="font-size:10px;">|</span>');

    if (currentStatus === 'Completed' || currentStatus === 'Delivered') {
        let delDateStr = d['Delivered Date'] || d.actionDate;
        let dateDisplay = '';
        if (delDateStr) {
            let fmtDate = KafakDates.format(KafakDates.parse(delDateStr));
            dateDisplay = `<div style="background:#f0fff4; border:1px solid #bbf7d0; padding:8px; border-radius:8px; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center;"><div style="font-size:11px; color:#15803d; font-weight:700;"><i class="fas fa-check-circle me-1"></i> Delivered: ${fmtDate}</div><button onclick="event.stopPropagation(); editDeliveredDate('${d.orderid}', '${delDateStr}')" class="btn btn-sm btn-light border py-0 px-2 shadow-sm" style="font-size:10px; border-radius:6px;">✏️</button></div>`;
        } else {
            dateDisplay = `<div style="background:#f0fff4; border:1px solid #bbf7d0; padding:8px; border-radius:8px; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center;"><div style="font-size:11px; color:#15803d; font-weight:700;"><i class="fas fa-check-circle me-1"></i> Delivered</div><button onclick="event.stopPropagation(); editDeliveredDate('${d.orderid}', '')" class="btn btn-sm btn-light border py-0 px-2 shadow-sm" style="font-size:10px; border-radius:6px;">✏️</button></div>`;
        }
        let revertBtn = `<button onclick="event.stopPropagation(); highlightCard(this); revertCompletedOrder('${d.orderid}')" class="btn btn-outline-warning text-dark fw-bold w-100 mt-2 shadow-sm" style="font-size:12px; border-width:2px; border-radius:8px;"><i class="fas fa-undo-alt me-1"></i> Move Back to Dispatched</button>`;
        buttons = dateDisplay + `<button class="btn btn-secondary w-100 disabled fw-bold shadow-none" style="opacity:0.7; border-radius:8px;">✅ Order Completed</button>` + revertBtn;
    }
    else if (logicType === 'pending') {
        let waBtnLabel = (currentStatus === 'Sent') ? 'Resend' : 'Invoice';
        let actionBtn = '';
        if (currentStatus === 'Sent') {
            actionBtn = `<button class="btn btn-success shadow-sm border-0 d-flex align-items-center justify-content-center fw-bold" style="width:100px; border-radius:10px; background:#198754;" onclick="event.stopPropagation(); highlightCard(this); instantStatusChange(this, '${d.orderid}', 'Paid')" title="Mark as Paid">💰 PAID</button>`;
        } else {
            actionBtn = `<button class="btn btn-primary shadow-sm border-0 d-flex align-items-center justify-content-center fw-bold" style="width:100px; border-radius:10px; background:#0d6efd;" onclick="event.stopPropagation(); highlightCard(this); instantStatusChange(this, '${d.orderid}', 'Sent')" title="Mark as Sent">SENT <i class="fas fa-arrow-right ms-1"></i></button>`;
        }
        buttons = `<div class="d-flex gap-2 w-100"><button class="btn-custom btn-wa flex-grow-1" onclick="event.stopPropagation(); highlightCard(this); sendWA(${index}, '${type}')"><i class="fab fa-whatsapp"></i> ${waBtnLabel}</button>${actionBtn}</div>`;
    }
    else if (logicType === 'paid') {
        buttons = `<div class="d-flex gap-2 align-items-center w-100"><button class="btn-custom btn-dispatch flex-grow-1" onclick="highlightCard(this); updateOrder('${d.orderid}', 'Dispatched')">📦 DISPATCH</button><div style="width: 40px; display: flex; justify-content: center;"><input type="checkbox" class="order-cb cb-group-${groupId}" style="width: 22px; height: 22px; cursor: pointer;" value="${index}" onclick="event.stopPropagation(); checkSelectAllStatus();"></div></div>`;
    }
    else if (logicType === 'dispatched') {
        let trackNum = String(d.tracking || '').trim();
        let rawProvider = String(d.provider || d.Courier_Provider || 'DTDC').trim().toUpperCase();
        let trackLink = '';
        if (rawProvider.includes('DTDC')) {
            if (trackNum.length > 9) trackLink = `https://www.dtdc.in/tracking/tracking_results.asp?trno=${trackNum}`;
            else trackLink = `https://www.google.com/search?q=DTDC+tracking+${trackNum}`;
        } else if (rawProvider.includes('POST') || rawProvider.includes('INDIA')) {
            trackLink = `https://www.indiapost.gov.in/layouts/15/dop.portal.tracking/trackconsignment.aspx`;
        } else if (rawProvider.includes('SPEED') || rawProvider.includes('SAFE')) {
            trackLink = `https://www.gokulamspeedandsafe.com/speedandsafe-tracking/`;
        } else {
            trackLink = `https://www.google.com/search?q=${encodeURIComponent(rawProvider)}+tracking+${trackNum}`;
        }
        let dispDateStr = d['Dispatched Date'] || d.actionDate || d.timestamp;
        let formattedDispDate = KafakDates.format(KafakDates.parse(dispDateStr));
        let dateHtml = `<div style="background:#f0fdf4; border:1px solid #dcfce7; padding:8px; border-radius:8px; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center;"><div style="font-size:11px; color:#166534; font-weight:700;"><i class="fas fa-shipping-fast me-1"></i> Dispatched: ${formattedDispDate}</div><button onclick="event.stopPropagation(); editDispatchDate('${d.orderid}', '${dispDateStr}')" class="btn btn-sm btn-light border py-0 px-2" style="font-size:10px;">✏️</button></div>`;
        let trkBtnHtml = '';
        let isInTrackedList = (trackNum || meta.isTracked);
        let scanIconBtn = `<button onclick="event.stopPropagation(); highlightCard(this); startScanner('tracking_single', '${d.orderid}')" class="btn btn-outline-dark shadow-sm d-flex align-items-center justify-content-center" title="Scan Barcode" style="width:40px; border-radius:10px;"><i class="fas fa-barcode"></i></button>`;

        let isPost = rawProvider.includes('POST') || rawProvider.includes('INDIA');

        if (trackNum) {
            let searchBtnHtml = isPost
                ? `<button onclick="event.stopPropagation(); highlightCard(this); showAdminTrackingPopup('${trackNum}');" class="btn btn-custom btn-track d-flex align-items-center justify-content-center" style="width: 40px; flex:none; background:#0f172a; color:#fff;"><i class="fas fa-history"></i></button>`
                : `<a href="${trackLink}" target="_blank" onclick="event.stopPropagation(); highlightCard(this);" class="btn btn-custom btn-track d-flex align-items-center justify-content-center" style="width: 40px; flex:none;"><i class="fas fa-search"></i></a>`;

            trkBtnHtml = `<div class="d-flex gap-1 mb-2 w-100"><button class="btn-custom btn-track flex-grow-1" onclick="highlightCard(this); editTracking('${d.orderid}', '${trackNum}')">🚚 TRK: ${trackNum}</button>${scanIconBtn}${searchBtnHtml}</div>`;
        } else {
            let moveBtn = !isInTrackedList ? `<button onclick="event.stopPropagation(); updateAdminMeta('${d.orderid}', 'tracked', 'T')" class="btn btn-outline-secondary shadow-sm" title="Move to Tracked Tab" style="width:40px; border-radius:10px;"><i class="fas fa-arrow-right"></i></button>` : '';
            trkBtnHtml = `<div class="d-flex gap-1 mb-2 w-100"><button class="btn btn-danger flex-grow-1 fw-bold shadow-sm" style="border-radius:10px; font-size:12px; letter-spacing:0.5px;" onclick="highlightCard(this); editTracking('${d.orderid}', '')">⚠️ ADD TRK</button>${scanIconBtn}${moveBtn}</div>`;
        }
        // 🔥 കാർഡിൽ ഓരോന്നിന്റെയും എമൗണ്ട് കാണിക്കാനും, കൊറിയർ അനുസരിച്ച് ചെക്ക്ബോക്സ് ഡിസേബിൾ ചെയ്യാനും
        let cbHtml = '';
        let metaStr = String(d.adminMeta || '');
        let isManifested = metaStr.includes('IB');

        // നിലവിലുള്ള കൊറിയർ ഏതാണെന്ന് കണ്ടുപിടിക്കുന്നു
        let stateForProv = String(d.state || d.State || 'KERALA').toUpperCase().trim();
        let currentProvider = String(d.provider || d.Courier_Provider || '').toUpperCase().trim();
        if (!currentProvider || currentProvider === 'COURIER' || currentProvider === 'UNDEFINED' || currentProvider === 'N/A') {
            currentProvider = getDefaultCourierForState(stateForProv);
        }

        // India Post / Speed Post ആണോ എന്ന് ചെക്ക് ചെയ്യുന്നു
        let isIndiaPost = currentProvider.includes('INDIA POST') || (currentProvider.includes('SPEED') && !currentProvider.includes('SAFE')) || currentProvider === 'POST';

        if (isInTrackedList) {
            let bookedBadge = '';
            if (isManifested) {
                let tMatch = metaStr.match(/IB_(\d+)/);
                let tAmt = tMatch ? ` (₹${tMatch[1]})` : '';
                bookedBadge = `<span class="badge bg-success bg-opacity-10 text-success border border-success px-2 py-1 me-2 d-flex align-items-center" style="font-size:10px;"><i class="fas fa-check-circle me-1"></i> BOOKED${tAmt}</span>`;
            }

            // India post ആണെങ്കിൽ മാത്രം ചെക്ക്ബോക്സ് enable ചെയ്യുന്നു
            let cbState = isIndiaPost ? '' : 'disabled';
            let cursorState = isIndiaPost ? 'cursor: pointer;' : 'cursor: not-allowed; opacity: 0.4;';
            let toolTip = isIndiaPost ? '' : 'title="Only India Post / Speed Post orders can be booked"';

            cbHtml = `
            <div class="d-flex align-items-center">
                ${bookedBadge}
                <div style="width: 45px; display: flex; justify-content: center; align-items: center;" ${toolTip}>
                    <input type="checkbox" class="order-cb cb-group-${groupId}" style="width: 22px; height: 22px; ${cursorState}" value="${index}" onclick="event.stopPropagation(); checkSelectAllStatus();" ${cbState}>
                </div>
            </div>`;
        }

        buttons = `${dateHtml}${trkBtnHtml}<div class="d-flex justify-content-between align-items-center w-100"><button class="btn-custom btn-complete flex-grow-1 me-2" onclick="highlightCard(this); updateOrder('${d.orderid}', 'Completed')">✅ Complete</button>${cbHtml}</div>`;
    }

    let currentProvider = String(d.provider || d.Courier_Provider || '').toUpperCase().trim();
    let stateForProv = String(d.state || d.State || 'KERALA').toUpperCase().trim();

    // 🔥 FIX: Hardcode ozhivakki, sheet-il ninnum thaniye edukkunnu
    if (!currentProvider || currentProvider === 'COURIER' || currentProvider === 'UNDEFINED' || currentProvider === 'N/A') {
        currentProvider = getDefaultCourierForState(stateForProv);
    }

    let providerOptions = '';
    availableProviders.forEach(prov => {
        let isSelected = (currentProvider === String(prov).toUpperCase().trim()) ? 'selected' : '';
        providerOptions += `<option value="${prov}" ${isSelected}>${prov}</option>`;
    });

    let isDirectSelected = (String(d.provider || d.Courier_Provider).toUpperCase() === 'DIRECT') ? 'selected' : '';
    providerOptions += `<option value="Direct" ${isDirectSelected} style="font-weight:bold; color:#d97706;">🛵 Direct Delivery</option>`;

    let directEditBtn = isDirectSelected ? `<button class="btn btn-sm btn-warning ms-1 me-2 shadow-sm" style="padding:2px 6px; font-size:10px; border-radius:4px;" onclick="event.stopPropagation(); openDirectDeliveryPopup('${d.orderid}')" title="Edit Delivery Charge"><i class="fas fa-edit"></i></button>` : '';

    // 🔥 NEW: Cheruthen Badge
    let productType = d.product || 'Vanthen';
    let productBadge = productType === 'Cheruthen' ? `<span class="badge bg-warning text-dark ms-2 shadow-sm border border-dark" style="font-size:9px; letter-spacing:0.5px; position:relative; top:-2px;">CHERUTHEN</span>` : '';
    if(d.items?.length)productBadge='<span class="badge bg-danger ms-2">MIXED</span>';

    return `
    <div class="col-12 col-md-12 col-lg-12 card-lazy-enter" data-card-cheruthen="${orderHasCheruthen(d)?1:0}" data-card-group="${groupId}" data-card-courier="${d.provider || d.Courier_Provider || ''}" data-card-qty="${d.quantity || 1}">
        <div class="order-card p-3">
            <div class="d-flex justify-content-between align-items-start mb-2">
                <div>${headerLeft}</div>
                <div>${topActions}</div>
            </div>
            ${fraudAlertHtml}
            <div class="text-end text-muted small mb-2" style="font-size:10px; float: right">${formattedDate}</div>
            ${paidTimeHTML}
            <div class="cust-name">${safe(d.name)} ${productBadge}</div>
            ${d.items?.length?`<div class="text-muted mb-2" style="font-size:11px;line-height:1.4;">${d.items.map(i=>`${safe(i.product)} ${Number(i.packGrams)}g × ${Number(i.quantity)}`).join(' · ')}</div>`:''}
            <div class="mb-2"><span class="stats-badge-blue">📦 ${totalBottles} Btls</span> <span class="stats-badge-purple">🛍️ ${totalOrders} Ords</span></div>
            <div class="cust-details">
                ${[d.house?`<b>${safe(d.house)}</b>`:'',safe(d.place),safe(d.postoffice)].filter(Boolean).join(', ')}<br>
                ${safe(d.district)}, ${safe(d.state)} - <b>${d.pincode}</b>
                <div class="mt-2" style="font-size:11px;">${contactLine}</div>
            </div>
            <div class="info-box mt-2">
                <span>${d.quantity} Bottles</span>
                <div class="d-flex align-items-center">
                    <select class="form-select form-select-sm border-secondary shadow-sm" style="width:120px; font-size:11px; font-weight:bold; padding:2px 5px;" onchange="event.stopPropagation(); changeCourier('${d.orderid}', this.value)">
                        ${providerOptions}
                    </select>
                    ${directEditBtn}
                    <span class="fw-bold text-success d-flex align-items-center ms-1" id="price-box-${d.orderid}">${priceInfo.breakdownText}</span>
                </div>
            </div>
            ${waSelectorHTML}
            ${oldTrackingInfo} <div class="action-area mt-2" style="display:block;">${buttons}</div>
        </div>
    </div>`;
}
// 🔥 UPDATED: Sync Button UI (Orders + Expenses കൂട്ടാൻ)
function updateSyncButtonUI() {
    let pendingUpdates = JSON.parse(localStorage.getItem('pendingUpdates') || "[]");
    let pendingExpenses = JSON.parse(localStorage.getItem('pendingExpenses') || "[]");
    let pendingPostalTrackers = JSON.parse(localStorage.getItem('pendingPostalTrackers') || "[]");

    let totalPending = pendingUpdates.length + pendingExpenses.length + pendingPostalTrackers.length;

    const syncBtn = $('#sync-btn');
    const logoPlaceholder = $('#logo-placeholder');
    const headerLogo = $('#header-logo');
    const badge = $('#sync-badge-count');

    // ഹെഡറിലെ മെയിൻ സിങ്ക് ബട്ടൺ
    if (totalPending > 0) {
        syncBtn.css('display', 'flex'); logoPlaceholder.hide(); badge.text(totalPending);
    } else {
        syncBtn.hide(); logoPlaceholder.show(); headerLogo.show();
    }

    // 🔥 EXPENSE TAB-ൽ തനിയെ വരുന്ന SYNC ALERT & BUTTON
    $('#exp-sync-alert').remove(); // പഴയത് കളയുന്നു
    if (pendingExpenses.length > 0) {
        let alertHtml = `
        <div id="exp-sync-alert" class="alert alert-warning d-flex justify-content-between align-items-center p-3 mb-3 shadow-sm border-warning" style="border-radius:12px; background:#fffbeb;">
            <div style="font-size:12px; font-weight:800; color:#b45309;">
                <i class="fas fa-wifi text-danger me-1"></i> ${pendingExpenses.length} Expense(s) Offline!
            </div>
            <button type="button" onclick="syncWithServer()" class="btn btn-dark shadow-sm" style="font-size:11px; font-weight:800; border-radius:8px; padding:6px 12px;">SYNC NOW <i class="fas fa-cloud-upload-alt ms-1"></i></button>
        </div>`;
        $('#expense-form').prepend(alertHtml);
    }
}


// 🔥 1. SMART TAB LIMITS (Active Tabs: Unlimited, History Tabs: 20)
function adminDayKey(value) {
    const date = value instanceof Date ? value : new Date(value);
    if (!Number.isFinite(date.getTime())) return '';
    adminDayKey.formatter ||= new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
    const parts = Object.fromEntries(adminDayKey.formatter.formatToParts(date).map(part => [part.type,part.value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
}
// Choose actual activity dates per tab, so a weekend/gap never empties a nonempty queue.
function adminRecentActivityDays(entries) {
    const days = {sent:new Set(), disp_new:new Set(), disp_track:new Set()};
    for (const {tab,time} of entries) {
        if (!days[tab] || !Number.isFinite(time) || time <= 0) continue;
        const day = adminDayKey(time);
        if (day) days[tab].add(day);
    }
    return Object.fromEntries(Object.entries(days).map(([tab,dates]) => [tab,new Set([...dates].sort().slice(-2))]));
}
function adminActivityVisible(tab, time, days, expanded = {}) {
    if (!Object.prototype.hasOwnProperty.call(days,tab) || expanded[tab]) return true;
    if (!Number.isFinite(time) || time <= 0) return true;
    return days[tab].has(adminDayKey(time));
}
window.tabLimits = { new: Infinity, sent: Infinity, paid_new: Infinity, paid_print: Infinity, disp_new: Infinity, disp_track: Infinity };

window.expandedOrderHistory={};
function hasOlderOrdersForTab(tabKey) {
    if(['new','sent','paid_new','paid_print','disp_new','disp_track'].includes(tabKey))return false;
    if(!businessApi || !businessHistoryNext)return false;
    return businessHistoryGroups.some(group=>{
        if(group.tab!==tabKey)return false;
        if(window.activeProducts&&!window.activeProducts.has((group.product||defaultProductName()).trim()))return false;
        const s=String(group.state||'').toUpperCase().trim();
        const state=!s||s==='KERALA'?'KL':s.includes('LAK')?'LD':s.includes('KARN')?'KA':s.includes('TAMIL')||s.includes('TN')?'TN':'OTHER';
        return !window.activeStateFilter||window.activeStateFilter===state;
    });
}

window.loadMoreCards = async function (tabKey) {
    if(['sent','disp_new','disp_track'].includes(tabKey)){window.expandedOrderHistory[tabKey]=true;filterOrders(false);return;}
    if(hasOlderOrdersForTab(tabKey)){
        if(businessHistoryLoading)return;
        businessHistoryLoading=true;
        const generation=businessFetchSerial,cursor=businessHistoryNext;
        try{
            const response=await businessApi.orders({before:cursor});
            if(generation!==businessFetchSerial)return;
            if(response.result!=='success')throw Error('Older orders could not be loaded.');
            const known=new Set(allOrders.map(o=>o.orderid));
            for(const o of response.data)if(!known.has(o.orderid)){
                o._searchStr=[o.name,o.orderid,o.house,o.place,o.postoffice,o.district,o.state,o.pincode,o.phone,o.whatsapp,o.paidNum].filter(Boolean).join(' ').toLowerCase();
                allOrders.push(o);known.add(o.orderid);
            }
            businessHistoryNext=response.next||null;businessHistoryGroups=response.remainingGroups||[];
            localStorage.setItem('allOrdersCache',JSON.stringify(allOrders));
            window.tabLimits[tabKey]+=50;filterOrders(false);
        }catch(error){showToast('error',error.message);}
        finally{businessHistoryLoading=false;}
        return;
    }
    // ലോഡ് ആവുന്ന സമയത്ത് ബട്ടൺ കറങ്ങാൻ (Loading അനിമേഷൻ)
    let btn = document.querySelector(`#loader-box-${tabKey} button`);
    if (btn) btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Loading...';

    // ചെറിയൊരു ഡിലേ കൊടുത്ത് ലോഡ് ചെയ്യുന്നു (സ്ക്രീൻ ഫ്രീസ് ആവാതിരിക്കാൻ)
    setTimeout(() => {
        window.tabLimits[tabKey] += 50; // ക്ലിക്ക് ചെയ്യുമ്പോൾ 50 എണ്ണം വീതം കൂടും
        filterOrders(false);
    }, 50);
};

// 🔥 2. പുതിയ സൂപ്പർ ഫാസ്റ്റ് Filter ഫംഗ്ഷൻ (Zero Lag Search)
function normalizePhoneSearch(value) {
    let digits = String(value || '').replace(/\D/g, '');
    if (digits.length === 14 && digits.startsWith('0091')) digits = digits.slice(4);
    else if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
    else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
    return digits;
}

function matchesOrderSearch(order, term) {
    if (order._searchStr && order._searchStr.includes(term)) return true;
    if (!/^[+\d\s().-]+$/.test(term)) return false;
    const digits = normalizePhoneSearch(term);
    if (digits.length < 4) return false;
    return ['phone', 'whatsapp', 'altphone', 'paidNum'].some(key =>
        normalizePhoneSearch(order[key]).includes(digits)) ||
        Boolean(order._searchStr && order._searchStr.includes(digits));
}

window.filterOrders = function (resetLimits = true) {
    let searchInput = document.getElementById('searchInput');
    let term = searchInput ? searchInput.value.toLowerCase().trim() : '';

    if (resetLimits) {
        window.tabLimits = { new: Infinity, sent: Infinity, paid_new: Infinity, paid_print: Infinity, disp_new: Infinity, disp_track: Infinity };
    }

    const clearBtn = document.getElementById('btn-clear-search');
    if (clearBtn) clearBtn.style.display = term.length > 0 ? 'block' : 'none';

    const tabsContainer = document.getElementById('tabs-container');
    const searchResultsArea = document.getElementById('search-results-area');
    const searchList = document.getElementById('list-search');

    if (term.length > 0) {
        // --- SEARCH MODE ---
        if (tabsContainer) tabsContainer.style.display = 'none';
        if (searchResultsArea) searchResultsArea.style.display = 'block';
        if (!searchList) return;

        let activeStatus = [];
        if ($('#pills-pending-tab').hasClass('active')) activeStatus = ['Pending', 'Sent'];
        else if ($('#pills-paid-tab').hasClass('active')) activeStatus = ['Paid'];
        else if ($('#pills-dispatched-tab').hasClass('active')) activeStatus = ['Dispatched'];
        else if ($('#pills-completed-tab').hasClass('active')) activeStatus = ['Completed', 'Delivered', 'Refunded', 'Archive'];

        let htmlBuffer = '';

        // 🔥 SUPER FAST SEARCH LOGIC (No Array Creations, No Inner Loops!)
        let matches = allOrders.filter(o => matchesOrderSearch(o, term));

        const searchDates = new Map(matches.map(o => [o, new Date(o.timestamp).getTime()]));
        matches.sort((a, b) => {
            let aIsActive = activeStatus.includes(a.Status) ? 1 : 0;
            let bIsActive = activeStatus.includes(b.Status) ? 1 : 0;
            if (aIsActive !== bIsActive) return bIsActive - aIsActive;
            return searchDates.get(b) - searchDates.get(a);
        });

        if (matches.length === 0) {
            htmlBuffer = `<div class="text-center text-muted mt-3 mb-2">No local results found.</div>`;
        } else {
            let prevWasActive = true;
            let limitedMatches = matches.slice(0, 100);

            const orderIndices = new Map();
            const customerStats = buildCustomerStats(allOrders);
            allOrders.forEach((o, index) => { if (!orderIndices.has(o.orderid)) orderIndices.set(o.orderid, index); });
            limitedMatches.forEach(d => {
                let isCurrentActive = activeStatus.includes(d.Status);
                if (activeStatus.length > 0 && prevWasActive && !isCurrentActive) {
                    htmlBuffer += `<div class="text-center my-2"><span class="badge bg-secondary bg-opacity-25 text-secondary rounded-pill px-3" style="font-size:10px;">OTHER RESULTS</span></div>`;
                    prevWasActive = false;
                }
                let originalIndex = orderIndices.get(d.orderid);
                htmlBuffer += createCardHTML(d, originalIndex, 'search', d.Status, false, '', customerStats);
            });

            if (matches.length > 100) {
                htmlBuffer += `<div class="text-center text-muted small mt-2">Showing top 100 results. Please be more specific.</div>`;
            }
        }

        htmlBuffer += `
            <div class="col-12 mt-3 text-center">
                <div class="p-3 border rounded-3 bg-light shadow-sm">
                    <div class="small text-muted mb-2">കാണുന്നില്ലേ? പഴയ ഓർഡറുകൾക്കായി ഷീറ്റിൽ സെർച്ച് ചെയ്യുക</div>
                    <button onclick="searchOnServer(document.getElementById('searchInput').value)" class="btn btn-dark rounded-pill px-4 fw-bold">
                        <i class="fas fa-cloud-download-alt me-2"></i> Search Entire Database
                    </button>
                </div>
            </div>`;

        searchList.innerHTML = htmlBuffer;

    } else {
        // --- NORMAL TAB MODE ---
        if (tabsContainer) tabsContainer.style.display = 'block';
        if (searchResultsArea) searchResultsArea.style.display = 'none';
        renderTabs(allOrders);
    }
};

// 🔥 3. LIMITING LOGIC (Render Tabs called ONLY when needed)
function renderTabsWithLimit() {
    renderTabs(allOrders || []);
}
// 🔥 ARCHIVE / DELETE ORDER FUNCTION
// 🔥 ARCHIVE ORDER FUNCTION
window.archiveOrder = function (oid) {
    // 1. Check User Permission
    const currentUser = localStorage.getItem('kafakAdminUser');
    const isMaster = businessApi ? localStorage.getItem('kafakAdminRole') === 'master' : currentUser === 'master';

    // 2. HTML Content for Popup
    let htmlContent = `
        <div style="text-align:left; margin-bottom:10px;">
            <label style="font-size:12px; font-weight:700; color:#666;">SELECT REASON:</label>
            <select id="archive-reason" class="form-select mt-1" onchange="toggleReasonInput(this.value)">
                <option value="Duplicate">Duplicate Order (രണ്ടാമത് വന്നത്)</option>
                <option value="Test">Test Order (ടെസ്റ്റ് ചെയ്തത്)</option>
                <option value="Cancelled">Customer Cancelled</option>
                <option value="Other">Other (മറ്റുള്ളവ)</option>
            </select>
            <input type="text" id="archive-other-input" class="form-control mt-2" placeholder="എന്താണ് കാരണം?..." style="display:none;">
        </div>
    `;

    // 🔥 Master Admin ആണെങ്കിൽ മാത്രം DELETE Button കാണിക്കുന്നു
    let deleteBtnHtml = isMaster ?
        `<button type="button" onclick="confirmHardDelete('${oid}')" class="btn btn-danger w-100 mt-3 fw-bold"><i class="fas fa-trash-alt me-2"></i> PERMANENTLY DELETE</button>`
        : '';

    Swal.fire({
        title: 'Archive Order?',
        html: htmlContent + `<div id="del-btn-area">${deleteBtnHtml}</div>`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#444',
        confirmButtonText: 'Archive Order',
        cancelButtonText: 'Cancel',
        preConfirm: () => {
            let reason = document.getElementById('archive-reason').value;
            if (reason === 'Other') {
                reason = document.getElementById('archive-other-input').value;
            }
            if (!reason) {
                Swal.showValidationMessage('Please select or type a reason');
                return false;
            }
            return reason;
        }
    }).then((result) => {
        if (result.isConfirmed) {
            let reason = result.value;

            // ലോഡിംഗ് കാണിക്കുന്നു
            Swal.fire({ title: 'Archiving...', didOpen: () => Swal.showLoading() });

            // Server Call
            adminServiceFetch(scriptURL, {method:'POST', body:JSON.stringify({
                action: 'bulkUpdateStatus',
                updates: [{ oid: oid, status: 'Archive', reason: reason }]
            })}).then(response=>response.json()).then(function (response) {
                // 🔥 FIX: Response പരിശോധിക്കുന്നു
                let data = response;
                if (typeof response === 'string') {
                    try { data = JSON.parse(response); } catch (e) { }
                }

                if (data.result === 'success') {
                    // Local Update
                    let cached = JSON.parse(localStorage.getItem('allOrdersCache') || "[]");
                    let newCached = cached.filter(o => o.orderid !== oid);
                    localStorage.setItem('allOrdersCache', JSON.stringify(newCached));

                    Swal.fire('Archived!', 'Order moved to Archive.', 'success');
                    fetchOrders(true);
                } else {
                    Swal.fire('Error', 'Failed to archive.', 'error');
                }
            }).catch(() => {
                Swal.fire('Error', 'Network connection failed.', 'error');
            });
        }
    });
}

// 🔥 Helper for Dropdown
window.toggleReasonInput = function (val) {
    if (val === 'Other') document.getElementById('archive-other-input').style.display = 'block';
    else document.getElementById('archive-other-input').style.display = 'none';
}

// 🔥 HARD DELETE FUNCTION (Triggered from Button)
window.confirmHardDelete = function (oid) {
    Swal.fire({
        title: 'Are you sure?',
        text: "ഇത് തിരിച്ചെടുക്കാൻ സാധിക്കില്ല! ഓർഡർ പൂർണ്ണമായും ഡിലീറ്റ് ആകും.",
        icon: 'error',
        showCancelButton: true,
        confirmButtonColor: '#d33',
        cancelButtonColor: '#3085d6',
        confirmButtonText: 'Yes, DELETE IT!'
    }).then((result) => {
        if (result.isConfirmed) {
            Swal.fire({ title: 'Deleting...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

            adminServiceFetch(scriptURL, {
                method: 'POST',
                body: JSON.stringify({ action: 'deleteOrder', oid: oid })
            })
                .then(res => res.json())
                .then(data => {
                    if (data.result === 'success') {
                        // Local Cache Update
                        let cached = JSON.parse(localStorage.getItem('allOrdersCache') || "[]");
                        let newCached = cached.filter(o => o.orderid !== oid);
                        localStorage.setItem('allOrdersCache', JSON.stringify(newCached));

                        Swal.fire('Deleted!', 'Order has been deleted permanently.', 'success');
                        fetchOrders(true); // Refresh List
                    } else {
                        Swal.fire('Error', 'Failed to delete.', 'error');
                    }
                })
                .catch(err => Swal.fire('Error', 'Network Error', 'error'));
        }
    });
}

// 🔥 FULL FIXED updateOrder FUNCTION (Always saves Dispatched Date correctly!)
window.updateOrder = function (oid, status, tracking = null, skipConfirm = false, customDate = null, appendMessage = '') {
    let orderIndex = allOrders.findIndex(o => o.orderid === oid);
    if (orderIndex === -1) return;

    let trackingNum = tracking;

    let executeUpdate = () => {
        let updateObj = { oid: oid, status: status, actionDate: new Date() };
        if (trackingNum !== null) updateObj.tracking = trackingNum;
        if (appendMessage) updateObj.appendMessage = appendMessage;

        let updates = JSON.parse(localStorage.getItem('pendingUpdates') || "[]");
        let existingIndex = updates.findIndex(u => u.oid === oid && u.action === 'status');
        let existingOrder = allOrders.find(o => o.orderid === oid);

        let trueOldStatus = 'Pending';
        if (existingIndex > -1 && updates[existingIndex].oldStatus !== undefined) {
            trueOldStatus = updates[existingIndex].oldStatus;
        } else {
            trueOldStatus = existingOrder ? existingOrder.Status : 'Pending';
        }

        let currentMeta = existingOrder ? String(existingOrder.adminMeta || '') : '';
        let cleanMeta = currentMeta;
        let metaCleaned = false;

        // 🔥 FIX: Meta cleaning logic updated to preserve DDelivery tags
        if (['Pending', 'Sent'].includes(trueOldStatus) && ['Sent', 'Paid'].includes(status)) {
            if (currentMeta.includes('P') || currentMeta.includes('S') || currentMeta.includes('T')) {
                // P, S, T ടാഗുകൾ മാത്രം കളയുന്നു, DDelivery ടാഗ് നിലനിർത്തുന്നു
                cleanMeta = currentMeta.replace(/P_\d+/g, '').replace(/\b[PST]\b/g, '').replace(/\s+/g, ' ').trim();
                metaCleaned = true;
            }
        }

        // 🔥 NEW: Dispatched aakumpol loose sticker thaniye kurayan 'S' tag add cheyyunnu
        if (['Dispatched', 'Delivered', 'Completed'].includes(status)) {
            if (!cleanMeta.includes('S')) {
                cleanMeta = cleanMeta.replace(/P_\d+/g, '').trim();
                cleanMeta = (cleanMeta ? cleanMeta + " " : "") + "S P_" + Date.now();
                metaCleaned = true;
            }
        }

        // 🔥 EXTRA FIX: Ensure Direct Delivery values are preserved in order object
        if (cleanMeta.includes('DDelivery')) {
            let match = cleanMeta.match(/DDelivery([a-zA-Z]+)_(\d+)/);
            if (match) {
                allOrders[orderIndex].provider = 'Direct';
                allOrders[orderIndex].Courier_Provider = 'Direct';
                allOrders[orderIndex].Courier_Charge = parseInt(match[2]);
            }
        }

        // --- DATE & TIME LOGIC ---
        let finalActionDate = null;
        if (customDate) {
            finalActionDate = customDate;
        } else if (['Dispatched', 'Paid', 'Completed', 'Delivered'].includes(status)) {
            if (status === 'Paid' && existingOrder && (existingOrder.paidDate || existingOrder['Paid Date'])) {
                finalActionDate = existingOrder.paidDate || existingOrder['Paid Date'];
            } else if (status === 'Dispatched' && existingOrder && existingOrder['Dispatched Date']) {
                finalActionDate = existingOrder['Dispatched Date'];
            } else {
                let now = new Date();
                let y = now.getFullYear();
                let m = String(now.getMonth() + 1).padStart(2, '0');
                let d = String(now.getDate()).padStart(2, '0');
                let h = String(now.getHours()).padStart(2, '0');
                let min = String(now.getMinutes()).padStart(2, '0');
                finalActionDate = new Date().toISOString();
            }
        }

        if (trackingNum === null && !customDate && status === trueOldStatus) {
            if (existingIndex > -1) updates.splice(existingIndex, 1);
        } else {
            let updateObjParams = {
                oid: oid,
                action: 'status',
                status: status,
                oldStatus: trueOldStatus,
                time: new Date().getTime(),
                deleteRefund: (String(trueOldStatus).trim().toLowerCase() === 'refunded' && status !== 'Refunded')
            };

            if (trackingNum !== null) updateObjParams.tracking = trackingNum;
            if (finalActionDate) updateObjParams.actionDate = finalActionDate = KafakDates.iso(finalActionDate);
            if (appendMessage) updateObjParams.appendMessage = appendMessage;

            if (existingIndex > -1) updates[existingIndex] = updateObjParams;
            else updates.push(updateObjParams);
        }

        if (metaCleaned) {
            let metaIdx = updates.findIndex(u => u.oid === oid && u.action === 'meta' && u.provider === undefined);
            if (metaIdx > -1) updates[metaIdx].meta = cleanMeta;
            else updates.push({ oid: oid, action: 'meta', meta: cleanMeta, oldMeta: currentMeta, time: new Date().getTime() });
        }

        localStorage.setItem('pendingUpdates', JSON.stringify(updates));

        if (orderIndex !== -1) {
            allOrders[orderIndex].Status = status;
            if (trackingNum !== null) allOrders[orderIndex].tracking = trackingNum;
            if (metaCleaned) allOrders[orderIndex].adminMeta = cleanMeta;

            if (status === 'Paid' && finalActionDate) allOrders[orderIndex].paidDate = finalActionDate;
            if (status === 'Dispatched') {
                if (customDate) allOrders[orderIndex]['Dispatched Date'] = customDate;
                else if (!allOrders[orderIndex]['Dispatched Date'] && finalActionDate) allOrders[orderIndex]['Dispatched Date'] = finalActionDate;
            }
            if (status === 'Completed' || status === 'Delivered') {
                if (customDate) allOrders[orderIndex]['Delivered Date'] = customDate;
                else if (!allOrders[orderIndex]['Delivered Date'] && finalActionDate) allOrders[orderIndex]['Delivered Date'] = finalActionDate;
            }
            localStorage.setItem('allOrdersCache', JSON.stringify(allOrders));
        }

        if (document.getElementById('searchInput') && document.getElementById('searchInput').value.trim().length > 0) {
            filterOrders();
        } else {
            filterOrders(false);
        }
        updateSyncButtonUI();
    };

    if (skipConfirm) executeUpdate();
    else {
        let msg = status === 'Paid' ? 'Mark as Paid?' : `Change status to ${status}?`;
        confirmAction(msg, () => executeUpdate());
    }
};

window.editDispatchDate = async function (oid, currentDate) {
    // 1. Create a container for Flatpickr inside SweetAlert
    const { value: newDate } = await Swal.fire({
        title: 'Change Dispatch Date',
        html: `
            <div style="text-align:center;">
                <label style="font-size:12px; color:#666; font-weight:700; margin-bottom:5px; display:block;">SELECT NEW DATE & TIME (IST)</label>
                <input type="text" id="flatpickr-input" class="form-control text-center fw-bold" 
                       style="font-size:18px; padding:10px; border:2px solid #eee; border-radius:12px;" 
                       placeholder="Select Date...">
            </div>
        `,
        showCancelButton: true,
        confirmButtonText: 'Update',
        confirmButtonColor: '#2e7d32',
        focusConfirm: false,
        didOpen: () => {
            // 🔥 Initialize Flatpickr (Material Style)
            flatpickr("#flatpickr-input", {
                enableTime: true,
                dateFormat: "Y-m-d H:i",
                defaultDate: KafakDates.input(currentDate || new Date()),
                theme: "material_blue",
                time_24hr: false,
                disableMobile: false // Force custom picker even on mobile for consistency
            });
        },
        preConfirm: () => {
            return document.getElementById('flatpickr-input').value;
        }
    });

    if (newDate) {
        // Save locally & Sync
        // Format it to ISO String or keep as YYYY-MM-DD HH:MM for simplicity in script
        updateOrder(oid, 'Dispatched', null, true, newDate);
    }
}

// 🔥 EDIT DELIVERED DATE
window.editDeliveredDate = async function (oid, currentDate) {
    const { value: newDate } = await Swal.fire({
        title: 'Change Delivered Date (IST)',
        html: `
            <div style="text-align:center;">
                <input type="text" id="del-date-input" class="form-control text-center fw-bold" 
                       style="font-size:18px; padding:10px; border:2px solid #eee; border-radius:12px;" 
                       placeholder="Select Date...">
            </div>
        `,
        showCancelButton: true,
        confirmButtonText: 'Update',
        confirmButtonColor: '#198754', // Green
        didOpen: () => {
            flatpickr("#del-date-input", {
                enableTime: true,
                dateFormat: "Y-m-d H:i",
                defaultDate: KafakDates.input(currentDate || new Date()),
                theme: "material_blue",
                disableMobile: true
            });
        },
        preConfirm: () => document.getElementById('del-date-input').value
    });

    if (newDate) {
        // Status മാറ്റാതെ തന്നെ ഡേറ്റ് മാത്രം അപ്‌ഡേറ്റ് ചെയ്യുന്നു
        // അതിനായി വീണ്ടും 'Completed' സ്റ്റാറ്റസ് തന്നെ അയക്കുന്നു
        updateOrder(oid, 'Completed', null, true, newDate);
    }
}

// 🔥 1. SYNC CLICK FIX (ഓർഡറുകൾ, എക്സ്പെൻസ്, ട്രാക്കറുകൾ ചെക്ക് ചെയ്യാൻ)
window.syncWithServer = function () {
    let pendingUpdates = JSON.parse(localStorage.getItem('pendingUpdates') || "[]");
    let pendingExpenses = JSON.parse(localStorage.getItem('pendingExpenses') || "[]");
    let pendingPostalTrackers = JSON.parse(localStorage.getItem('pendingPostalTrackers') || "[]"); // 🔥 പുതിയതായി ചേർത്തു

    // മൂന്നും ഇല്ലെങ്കിൽ മാത്രം റിട്ടേൺ ചെയ്യുക
    if (pendingUpdates.length === 0 && pendingExpenses.length === 0 && pendingPostalTrackers.length === 0) return;

    renderSyncList();
    new bootstrap.Modal(document.getElementById('syncModal')).show();
};

// 🔥 UPDATED: BEAUTIFUL CARD-BASED SYNC LIST (Includes Sticker & Resend Info)
// 🔥 UPDATED: BEAUTIFUL CARD-BASED SYNC LIST (Includes Sticker & Resend Info)
const syncPreviewOrders = new Map();
let syncPreviewLoading = false;
async function loadSyncPreviewOrders(ids) {
    if (!businessApi || syncPreviewLoading || !ids.length) return;
    syncPreviewLoading = true;
    try {
        // Sequential reads avoid flooding the shared server for a large offline queue.
        for (const oid of ids) {
            try {
                const response = await businessApi.order(oid);
                syncPreviewOrders.set(oid, response.data || {name: 'Order details unavailable'});
            } catch (error) {
                syncPreviewOrders.set(oid, {name: error.status === 404 ? 'Order unavailable' : 'Order details unavailable'});
            }
        }
    } finally {
        syncPreviewLoading = false;
        renderSyncList();
    }
}

function renderSyncList() {
    let pendingUpdates = JSON.parse(localStorage.getItem('pendingUpdates') || "[]");
    let pendingExpenses = JSON.parse(localStorage.getItem('pendingExpenses') || "[]");
    let pendingPostalTrackers = JSON.parse(localStorage.getItem('pendingPostalTrackers') || "[]");
    let allOrdersLocal = JSON.parse(localStorage.getItem('allOrdersCache') || "[]");
    const loadedIds = new Set(allOrdersLocal.map(order => String(order.orderid)));
    const missingIds = [...new Set(pendingUpdates.map(update => String(update.oid || '')).filter(Boolean))]
        .filter(oid => !loadedIds.has(oid) && !syncPreviewOrders.has(oid));
    allOrdersLocal = [...syncPreviewOrders.entries()].map(([orderid, order]) => ({...order, orderid})).concat(allOrdersLocal);
    if (missingIds.length) void loadSyncPreviewOrders(missingIds);


    const list = document.getElementById('sync-preview-list');
    const countDisplay = document.getElementById('sync-count-display');

    let totalCount = pendingUpdates.length + pendingExpenses.length + pendingPostalTrackers.length;
    countDisplay.innerText = totalCount;
    list.innerHTML = '';

    if (totalCount === 0) {
        list.innerHTML = `
            <div class="text-center text-muted p-5">
                <i class="fas fa-check-circle fa-3x mb-3 text-success opacity-50"></i>
                <h6 class="fw-bold">Everything is synced!</h6>
                <div class="small">No pending changes found.</div>
            </div>`;
        $('#syncModal').modal('hide');
        updateSyncButtonUI();
        return;
    }

    // 1. Separate Updates (🔥 FIX: Separated all specific actions to avoid conflicts)
    let orderUpdates = pendingUpdates.filter(u => u.action !== 'meta' && u.action !== 'paidNum' && u.action !== 'phones' && u.action !== 'tracking' && !u.deleteRefund);
    let trackingUpdates = pendingUpdates.filter(u => u.action === 'tracking');
    let metaUpdates = pendingUpdates.filter(u => u.action === 'meta' && u.meta !== undefined);
    let courierUpdates = pendingUpdates.filter(u => u.action === 'meta' && u.provider !== undefined);
    let paidNumUpdates = pendingUpdates.filter(u => u.action === 'paidNum');
    let refundDeletions = pendingUpdates.filter(u => u.deleteRefund);

    let itemsHtml = '';

    // 🔥 POSTAL TRACKERS UI IN SYNC
    if (pendingPostalTrackers.length > 0) {
        itemsHtml += `<div class="fw-bold text-dark mb-2 mt-3" style="font-size:12px; letter-spacing:1px; text-transform:uppercase;">📮 Scanned Postal Trackers</div>`;
        pendingPostalTrackers.forEach(t => {
            let badgeClass = t.type === 'Speed' ? 'bg-danger' : 'bg-primary';
            itemsHtml += `
            <div class="bg-white border rounded-3 p-3 mb-2 shadow-sm position-relative" style="border-left: 4px solid #ffc107 !important;">
                <button class="btn btn-sm btn-outline-danger border-0 position-absolute top-0 end-0 mt-1 me-1 rounded-circle" style="width:28px;height:28px;padding:0;" onclick="removeScannedTracker('${t.id}')" title="Discard"><i class="fas fa-times"></i></button>
                <div class="fw-bold text-dark d-flex align-items-center" style="font-size:14px;">
                    <i class="fas fa-barcode text-muted me-2"></i> ${t.id}
                    <span class="badge ${badgeClass} ms-2" style="font-size:10px;">${t.type}</span>
                </div>
            </div>`;
        });
    }

    // 🔥 AUTO-ASSIGNED TRACKERS (From Printing)
    if (trackingUpdates.length > 0) {
        itemsHtml += `<div class="fw-bold text-dark mb-2 mt-3" style="font-size:12px; letter-spacing:1px; text-transform:uppercase;">🚚 Auto-Assigned Trackers (From Print)</div>`;
        trackingUpdates.forEach(u => {
            let order = allOrdersLocal.find(o => o.orderid === u.oid) || {};
            let custName = order.name || (businessApi ? 'Loading order details...' : 'Order details unavailable');
            let custPhone = String(order.phone || 'N/A').replace(/[^0-9]/g, '');
            let tType = String(u.tracking).startsWith('E') ? 'Speed' : 'Normal';
            let tClass = tType === 'Speed' ? 'danger' : 'primary';

            itemsHtml += `
            <div class="bg-white border rounded-3 p-3 mb-2 shadow-sm position-relative" style="border-left: 4px solid var(--bs-${tClass}) !important;">
                <button class="btn btn-sm btn-outline-danger border-0 position-absolute top-0 end-0 mt-1 me-1 rounded-circle" style="width:28px;height:28px;padding:0;" onclick="undoUpdate('${u.oid}', 'tracking')" title="Discard & Return Tracker"><i class="fas fa-times"></i></button>
                
                <div class="d-flex justify-content-between align-items-start mb-2 pe-4">
                    <div>
                        <div class="fw-bold text-dark" style="font-size:14px;"><i class="fas fa-user-circle text-muted me-1"></i> ${custName}</div>
                        <div class="text-muted mt-1 fw-bold" style="font-size:11px;"><i class="fas fa-phone-alt me-1 text-${tClass}"></i> ${custPhone}</div>
                    </div>
                    <div class="badge bg-light text-secondary border border-secondary border-opacity-25" style="font-size:9px;">${u.oid.split('-').pop()}</div>
                </div>
                
                <div class="bg-light p-2 rounded border border-dashed mt-2">
                    <div class="fw-bold text-dark" style="font-size:12px;"><i class="fas fa-barcode me-1 text-muted"></i> Track: <span class="text-${tClass}">${u.tracking}</span> <span class="badge bg-${tClass} ms-1" style="font-size:9px;">${tType}</span></div>
                </div>
            </div>`;
        });
    }

    // --- A. COURIER UPDATES (NEW BEAUTIFUL UI) ---
    if (courierUpdates.length > 0) {
        itemsHtml += `<div class="fw-bold text-dark mb-2 mt-2" style="font-size:12px; letter-spacing:1px; text-transform:uppercase;">🚚 Courier & Price Updates</div>`;
        courierUpdates.forEach(u => {
            let order = allOrdersLocal.find(o => o.orderid === u.oid) || {};
            let custName = order.name || (businessApi ? 'Loading order details...' : 'Order details unavailable');
            let custPhone = String(order.phone || 'N/A').replace(/[^0-9]/g, '');

            itemsHtml += `
            <div class="bg-white border rounded-3 p-3 mb-2 shadow-sm position-relative" style="border-left: 4px solid #ff9800 !important;">
                <button class="btn btn-sm btn-outline-danger border-0 position-absolute top-0 end-0 mt-1 me-1 rounded-circle" style="width:28px;height:28px;padding:0;" onclick="undoUpdate('${u.oid}', true)" title="Discard"><i class="fas fa-times"></i></button>
                
                <div class="d-flex justify-content-between align-items-start mb-2 pe-4">
                    <div>
                        <div class="fw-bold text-dark" style="font-size:14px;"><i class="fas fa-user-circle text-muted me-1"></i> ${custName}</div>
                        <div class="text-muted mt-1 fw-bold" style="font-size:11px;"><i class="fas fa-phone-alt me-1 text-success"></i> ${custPhone}</div>
                    </div>
                    <div class="badge bg-light text-secondary border border-secondary border-opacity-25" style="font-size:9px;">${u.oid.split('-').pop()}</div>
                </div>
                
                <div class="bg-light p-2 rounded border border-dashed mt-2 d-flex justify-content-between align-items-center">
                    <div class="d-flex align-items-center gap-2">
                        <div class="bg-warning text-white rounded-circle d-flex align-items-center justify-content-center" style="width:28px; height:28px; font-size:12px;"><i class="fas fa-truck"></i></div>
                        <div>
                            <div style="font-size:10px; color:#6c757d; font-weight:700; text-transform:uppercase;">New Courier</div>
                            <div class="fw-bold text-dark" style="font-size:13px;">${u.provider}</div>
                        </div>
                    </div>
                    <div class="text-end">
                        <div style="font-size:10px; color:#6c757d; font-weight:700; text-transform:uppercase;">New Total</div>
                        <div class="fw-bold text-success" style="font-size:14px;">₹${u.total}</div>
                    </div>
                </div>
            </div>`;
        });
    }

    // --- B. ORDER STATUS CHANGES ---
    if (orderUpdates.length > 0 || refundDeletions.length > 0) {
        itemsHtml += `<div class="fw-bold text-dark mb-2 mt-3" style="font-size:12px; letter-spacing:1px; text-transform:uppercase;">📦 Order Status Updates</div>`;
        [...orderUpdates, ...refundDeletions].forEach(u => {
            let order = allOrdersLocal.find(o => o.orderid === u.oid) || {};
            let custName = order.name || (businessApi ? 'Loading order details...' : 'Order details unavailable');
            let custPhone = String(order.phone || 'N/A').replace(/[^0-9]/g, '');

            let oldS = u.oldStatus || 'Pending';
            let newS = u.status;
            let actionHtml = '';

            if (u.deleteRefund) {
                actionHtml = `<div class="fw-bold text-danger"><i class="fas fa-trash-alt me-1"></i> Refund Deleted</div>`;
            } else if (u.tracking !== undefined) {
                if (u.tracking === '') {
                    actionHtml = `<div class="fw-bold text-danger"><i class="fas fa-eraser me-1"></i> Tracking Removed</div>`;
                } else {
                    actionHtml = `<div class="fw-bold text-dark"><i class="fas fa-barcode me-1 text-muted"></i> Track: <span class="text-primary">${u.tracking}</span></div>`;
                }
            } else {
                let oldCol = oldS === 'Paid' ? 'success' : (oldS === 'Sent' ? 'info text-dark' : 'secondary');
                let newCol = newS === 'Paid' ? 'success' : (newS === 'Dispatched' ? 'primary' : 'dark');
                actionHtml = `
                    <div class="d-flex align-items-center gap-2">
                        <span class="badge bg-${oldCol} bg-opacity-25 text-${oldCol} border border-${oldCol} border-opacity-50 px-2 py-1">${oldS}</span>
                        <i class="fas fa-long-arrow-alt-right text-muted"></i>
                        <span class="badge bg-${newCol} px-2 py-1 shadow-sm">${newS}</span>
                    </div>`;
            }

            itemsHtml += `
            <div class="bg-white border rounded-3 p-3 mb-2 shadow-sm position-relative" style="border-left: 4px solid #0d6efd !important;">
                <button class="btn btn-sm btn-outline-danger border-0 position-absolute top-0 end-0 mt-1 me-1 rounded-circle" style="width:28px;height:28px;padding:0;" onclick="undoUpdate('${u.oid}', false)" title="Discard"><i class="fas fa-times"></i></button>
                
                <div class="d-flex justify-content-between align-items-start mb-2 pe-4">
                    <div>
                        <div class="fw-bold text-dark" style="font-size:14px;"><i class="fas fa-user-circle text-muted me-1"></i> ${custName}</div>
                        <div class="text-muted mt-1 fw-bold" style="font-size:11px;"><i class="fas fa-phone-alt me-1 text-primary"></i> ${custPhone}</div>
                    </div>
                    <div class="badge bg-light text-secondary border border-secondary border-opacity-25" style="font-size:9px;">${u.oid.split('-').pop()}</div>
                </div>
                
                <div class="bg-light p-2 rounded border border-dashed mt-2">
                    ${actionHtml}
                </div>
            </div>`;
        });
    }

    // --- C. PAID NUMBER UPDATES ---
    if (paidNumUpdates.length > 0) {
        itemsHtml += `<div class="fw-bold text-dark mb-2 mt-3" style="font-size:12px; letter-spacing:1px; text-transform:uppercase;">📱 Payment Contact Updates</div>`;
        paidNumUpdates.forEach(u => {
            let order = allOrdersLocal.find(o => o.orderid === u.oid) || {};
            let custName = order.name || (businessApi ? 'Loading order details...' : 'Order details unavailable');

            itemsHtml += `
            <div class="bg-white border rounded-3 p-3 mb-2 shadow-sm position-relative" style="border-left: 4px solid #198754 !important;">
                <button class="btn btn-sm btn-outline-danger border-0 position-absolute top-0 end-0 mt-1 me-1 rounded-circle" style="width:28px;height:28px;padding:0;" onclick="undoUpdate('${u.oid}', 'paidNum')" title="Discard"><i class="fas fa-times"></i></button>
                <div class="fw-bold text-dark mb-1" style="font-size:13px;"><i class="fas fa-user-circle text-muted me-1"></i> ${custName}</div>
                <div class="d-flex align-items-center gap-2 mt-2">
                    <span class="badge bg-success bg-opacity-10 text-success border border-success border-opacity-25 px-2 py-1"><i class="fas fa-mobile-alt me-1"></i> Paid By: ${u.num}</span>
                </div>
            </div>`;
        });
    }

    // --- D. META & PRINT UPDATES ---
    if (metaUpdates.length > 0) {
        itemsHtml += `<div class="fw-bold text-dark mb-2 mt-3" style="font-size:12px; letter-spacing:1px; text-transform:uppercase;">⚙️ Meta Updates</div>`;
        metaUpdates.forEach(u => {
            let order = allOrdersLocal.find(o => o.orderid === u.oid) || {};
            let custName = order.name || (businessApi ? 'Loading order details...' : 'Order details unavailable');

            let oldMetaStr = u.oldMeta || '';
            let newMetaStr = u.meta || '';

            let oldStatus = getMetaStatus(oldMetaStr);
            let newStatus = getMetaStatus(newMetaStr);

            let changedLines = [];

            if (oldStatus.contact !== newStatus.contact) {
                let contactIcon = newStatus.contact === 'whatsapp' ? 'fab fa-whatsapp text-success' : (newStatus.contact === 'alt' ? 'fas fa-phone-square text-secondary' : (newStatus.contact === 'paid' ? 'fas fa-money-bill-wave text-success' : 'fas fa-phone-alt text-primary'));
                let contactLabel = newStatus.contact === 'whatsapp' ? 'WhatsApp' : (newStatus.contact === 'alt' ? 'Alt Phone' : (newStatus.contact === 'paid' ? 'Paid Phone' : 'Main Phone'));
                changedLines.push(`Contact: <span class="fw-bold text-dark"><i class="${contactIcon}"></i> ${contactLabel}</span>`);
            }

            if (!oldMetaStr.includes('P') && newMetaStr.includes('P')) {
                changedLines.push(`Status: <span class="fw-bold text-dark"><i class="fas fa-print text-warning"></i> Marked as Printed</span>`);
            } else if (oldMetaStr.includes('P') && !newMetaStr.includes('P')) {
                changedLines.push(`Status: <span class="fw-bold text-dark"><i class="fas fa-undo text-secondary"></i> Moved back to Unprinted</span>`);
            }

            if (!oldMetaStr.includes('T') && newMetaStr.includes('T')) {
                changedLines.push(`Tab: <span class="fw-bold text-dark"><i class="fas fa-truck text-info"></i> Moved to Tracked Tab</span>`);
            } else if (oldMetaStr.includes('T') && !newMetaStr.includes('T')) {
                changedLines.push(`Tab: <span class="fw-bold text-danger"><i class="fas fa-undo text-secondary"></i> Removed from Tracked Tab</span>`);
            }

            if (!oldMetaStr.includes('S') && newMetaStr.includes('S')) {
                let qty = order.quantity || 1;
                changedLines.push(`Action: <span class="fw-bold text-dark"><i class="fas fa-sticky-note text-danger"></i> Label Printed (Qty: ${qty})</span>`);
            }

            if (!oldMetaStr.includes('R') && newMetaStr.includes('R')) {
                changedLines.push(`Action: <span class="fw-bold text-danger"><i class="fas fa-reply-all"></i> Marked for Resend</span>`);
            }

            if (changedLines.length === 0) changedLines.push("Internal Meta Updated");

            let detailsHtml = changedLines.map(line => `<div class="mt-1 text-muted" style="font-size:12px;">${line}</div>`).join('');

            itemsHtml += `
            <div class="bg-white border rounded-3 p-3 mb-2 shadow-sm position-relative" style="border-left: 4px solid #6c757d !important;">
                <button class="btn btn-sm btn-outline-danger border-0 position-absolute top-0 end-0 mt-1 me-1 rounded-circle" style="width:28px;height:28px;padding:0;" onclick="undoUpdate('${u.oid}', true)" title="Discard"><i class="fas fa-times"></i></button>
                <div class="fw-bold text-dark mb-1" style="font-size:13px;"><i class="fas fa-user-circle text-muted me-1"></i> ${custName}</div>
                ${detailsHtml}
            </div>`;
        });
    }

    // --- E. EXPENSES ---
    if (pendingExpenses.length > 0) {
        itemsHtml += `<div class="fw-bold text-dark mb-2 mt-3" style="font-size:12px; letter-spacing:1px; text-transform:uppercase;">💸 New Expenses</div>`;
        pendingExpenses.forEach((exp, index) => {
            itemsHtml += `
            <div class="bg-white border rounded-3 p-3 mb-2 shadow-sm position-relative" style="border-left: 4px solid #dc3545 !important;">
                <button class="btn btn-sm btn-outline-danger border-0 position-absolute top-0 end-0 mt-1 me-1 rounded-circle" style="width:28px;height:28px;padding:0;" onclick="undoExpenseUpdate('${exp.id}')" title="Discard"><i class="fas fa-times"></i></button>
                <div class="d-flex justify-content-between align-items-start mb-2 pe-4">
                    <div>
                        <div class="fw-bold text-dark" style="font-size:14px;"><i class="fas fa-receipt text-danger me-1"></i> ${exp.category}</div>
                        <div class="text-muted mt-1 fw-bold" style="font-size:11px;">${exp.vendor || 'No Vendor'}</div>
                    </div>
                    <div class="fw-bold text-danger" style="font-size:15px;">₹${exp.amount}</div>
                </div>
                <div class="bg-light p-2 rounded border border-dashed mt-2 small text-muted">
                    ${exp.description || 'No Description provided'}
                </div>
            </div>`;
        });
    }

    // --- F. PHONE NUMBERS UPDATES ---
    let phoneUpdates = pendingUpdates.filter(u => u.action === 'phones');
    if (phoneUpdates.length > 0) {
        itemsHtml += `<div class="fw-bold text-dark mb-2 mt-3" style="font-size:12px; letter-spacing:1px; text-transform:uppercase;">📱 Phone Number Updates</div>`;
        phoneUpdates.forEach(u => {
            let order = allOrdersLocal.find(o => o.orderid === u.oid) || {};
            let custName = order.name || (businessApi ? 'Loading order details...' : 'Order details unavailable');

            itemsHtml += `
            <div class="bg-white border rounded-3 p-3 mb-2 shadow-sm position-relative" style="border-left: 4px solid #8b5cf6 !important;">
                <button class="btn btn-sm btn-outline-danger border-0 position-absolute top-0 end-0 mt-1 me-1 rounded-circle" style="width:28px;height:28px;padding:0;" onclick="undoUpdate('${u.oid}', 'phones')" title="Discard"><i class="fas fa-times"></i></button>
                <div class="fw-bold text-dark mb-2" style="font-size:13px;"><i class="fas fa-user-circle text-muted me-1"></i> ${custName}</div>
                <div class="d-flex flex-wrap gap-2 mt-1">
                    <span class="badge bg-light text-dark border px-2 py-1"><i class="fas fa-phone-alt text-primary me-1"></i> ${u.data.phone || '-'}</span>
                    <span class="badge bg-light text-dark border px-2 py-1"><i class="fab fa-whatsapp text-success me-1"></i> ${u.data.whatsapp || '-'}</span>
                    ${u.data.altphone ? `<span class="badge bg-light text-dark border px-2 py-1"><i class="fas fa-phone-square text-secondary me-1"></i> ${u.data.altphone}</span>` : ''}
                </div>
            </div>`;
        });
    }

    list.innerHTML = itemsHtml;
}

// 🔥 UNIVERSAL UNDO UPDATE (Restores Everything to Previous State)
window.undoUpdate = function (oid, type) {
    let pendingUpdates = JSON.parse(localStorage.getItem('pendingUpdates') || "[]");
    let removedItem = null;

    // 1. PAID NUMBER UNDO
    if (type === 'paidNum') {
        removedItem = pendingUpdates.find(u => u.oid === oid && u.action === 'paidNum');
        if (removedItem) {
            let order = allOrders.find(o => o.orderid === oid);
            if (order) order.paidNum = removedItem.oldNum || "";
            pendingUpdates = pendingUpdates.filter(u => !(u.oid === oid && u.action === 'paidNum'));
        }
    }
    // 2. PHONES UNDO
    else if (type === 'phones') {
        removedItem = pendingUpdates.find(u => u.oid === oid && u.action === 'phones');
        if (removedItem) {
            let order = allOrders.find(o => o.orderid === oid);
            if (order) {
                order.phone = removedItem.oldPhones.phone;
                order.whatsapp = removedItem.oldPhones.whatsapp;
                order.altphone = removedItem.oldPhones.altphone;
                order.paidNum = removedItem.oldPhones.paidNum;
            }
            pendingUpdates = pendingUpdates.filter(u => !(u.oid === oid && u.action === 'phones'));
        }
    }
    // 🔥 3. NEW: TRACKING UNDO (Restores Local Balance & Updates Server)
    else if (type === 'tracking') {
        removedItem = pendingUpdates.find(u => u.oid === oid && u.action === 'tracking');
        if (removedItem) {
            let order = allOrders.find(o => o.orderid === oid);
            if (order) delete order.tracking;

            let tType = String(removedItem.tracking).startsWith('E') ? 'Speed' : 'Normal';

            // ലോക്കൽ ബാലൻസിലേക്ക് തിരികെ കയറ്റുന്നു
            if (window.trackingBalance && window.trackingBalance.fetched) {
                if (tType === 'Speed') window.trackingBalance.speed += 1;
                else window.trackingBalance.normal += 1;
            }

            pendingUpdates = pendingUpdates.filter(u => !(u.oid === oid && u.action === 'tracking'));

            // 🔥 'Used' സ്റ്റാറ്റസ് മായ്ച്ചു കളയാൻ സെർവറിലേക്ക് നിർദേശം നൽകുന്നു (OFFLINE SAFE)
            safeRevertTrackers([{ id: removedItem.tracking, type: tType }]);
        }
    }
    // 4. META UNDO (Contact Prefs, Printed, Tracked) & COURIER UNDO
    else if (type === true || type === 'meta') {
        let metaIndex = pendingUpdates.findIndex(u => u.oid === oid && u.action === 'meta');
        if (metaIndex > -1) {
            removedItem = pendingUpdates[metaIndex];
            let order = allOrders.find(o => o.orderid === oid);
            if (order) {
                if (removedItem.provider !== undefined) {
                    order.provider = removedItem.oldProvider;
                    order.Courier_Provider = removedItem.oldProvider;
                    order.Courier_Charge = removedItem.oldCharge;
                    order.Grand_Total = removedItem.oldTotal;
                }
                if (removedItem.meta !== undefined && removedItem.oldMeta !== undefined) {
                    order.adminMeta = removedItem.oldMeta;
                }
            }
            pendingUpdates.splice(metaIndex, 1);
        }
    }
    // 5. STATUS UNDO
    else {
        removedItem = pendingUpdates.find(u => u.oid === oid && u.action !== 'meta' && u.action !== 'paidNum' && u.action !== 'phones' && u.action !== 'tracking');
        if (removedItem) {
            let orderIndex = allOrders.findIndex(o => o.orderid === oid);
            if (orderIndex !== -1) {
                allOrders[orderIndex].Status = removedItem.oldStatus || "Pending";
                if (removedItem.tracking) delete allOrders[orderIndex].tracking;
                if (removedItem.status === 'Dispatched') delete allOrders[orderIndex]['Dispatched Date'];
                if (removedItem.status === 'Paid') delete allOrders[orderIndex]['Paid Date'];
            }
            pendingUpdates = pendingUpdates.filter(u => !(u.oid === oid && u.action !== 'meta' && u.action !== 'paidNum' && u.action !== 'phones' && u.action !== 'tracking'));
        }
    }

    localStorage.setItem('allOrdersCache', JSON.stringify(allOrders));
    localStorage.setItem('pendingUpdates', JSON.stringify(pendingUpdates));

    renderSyncList();
    updateSyncButtonUI();
    if (typeof updateBalanceUI === 'function') updateBalanceUI();

    let searchInput = document.getElementById('searchInput');
    if (searchInput && searchInput.value.trim() !== "") filterOrders(false);
    else renderTabsWithLimit(false);
}
// 🔥 3. UNDO EXPENSE (എക്സ്പെൻസ് സിങ്ക് ചെയ്യുന്നത് ക്യാൻസൽ ചെയ്യാൻ)
window.undoExpenseUpdate = function (id) {
    let pendingExpenses = JSON.parse(localStorage.getItem('pendingExpenses') || "[]");
    pendingExpenses = pendingExpenses.filter(e => e.id !== id);
    localStorage.setItem('pendingExpenses', JSON.stringify(pendingExpenses));
    renderSyncList();
    updateSyncButtonUI();
};

// 🔥 DISCARD ALL (Restores Everything including Tracking Numbers)
window.discardAllUpdates = function () {
    if (!confirm("Are you sure you want to discard ALL pending changes?")) return;

    let pendingUpdates = JSON.parse(localStorage.getItem('pendingUpdates') || "[]");
    let revertedTrackersForBackend = [];

    pendingUpdates.forEach(u => {
        let order = allOrders.find(o => o.orderid === u.oid);
        if (order) {
            if (u.action === 'meta') {
                if (u.oldProvider !== undefined) {
                    order.provider = u.oldProvider;
                    order.Courier_Provider = u.oldProvider;
                    order.Courier_Charge = u.oldCharge;
                    order.Grand_Total = u.oldTotal;
                }
                if (u.oldMeta !== undefined) {
                    order.adminMeta = u.oldMeta;
                }
            } else if (u.action === 'status') {
                order.Status = u.oldStatus || "Pending";
                if (u.tracking) delete order.tracking;
                if (u.status === 'Dispatched') delete order['Dispatched Date'];
                if (u.status === 'Paid') delete order['Paid Date'];
            } else if (u.action === 'paidNum') {
                order.paidNum = u.oldNum || "";
            } else if (u.action === 'phones') {
                order.phone = u.oldPhones.phone;
                order.whatsapp = u.oldPhones.whatsapp;
                order.altphone = u.oldPhones.altphone;
                order.paidNum = u.oldPhones.paidNum;
            } else if (u.action === 'tracking') { // 🔥 NEW: RESTORE TRACKING
                delete order.tracking;
                let tType = String(u.tracking).startsWith('E') ? 'Speed' : 'Normal';

                if (window.trackingBalance && window.trackingBalance.fetched) {
                    if (tType === 'Speed') window.trackingBalance.speed += 1;
                    else window.trackingBalance.normal += 1;
                }
                revertedTrackersForBackend.push({ id: u.tracking, type: tType });
            }
        }
    });

    // 🔥 ഡിലീറ്റ് ചെയ്ത എല്ലാ ട്രാക്കിങ് നമ്പറുകളുടെയും 'Used' സ്റ്റാറ്റസ് മായ്ക്കാൻ സെർവറിലേക്ക് അയക്കുന്നു (OFFLINE SAFE)
    if (revertedTrackersForBackend.length > 0) {
        safeRevertTrackers(revertedTrackersForBackend);
    }

    localStorage.setItem('allOrdersCache', JSON.stringify(allOrders));
    localStorage.removeItem('pendingUpdates');
    localStorage.removeItem('pendingExpenses');
    localStorage.removeItem('pendingPostalTrackers');
    scannedTrackers = [];

    filterOrders(false);
    $('#syncModal').modal('hide');
    updateSyncButtonUI();
    if (typeof updateBalanceUI === 'function') updateBalanceUI();
    showToast('info', 'All changes discarded & Tracking numbers restored!');
    fetchOrders(true);
}

// 🔥 UPDATED: FINAL UPLOAD (With Refund Deletion Logic)
async function finalConfirmSync() {
    if (window.kafakSyncInProgress) return;
    window.kafakSyncInProgress = true;
    try {
        // Web Locks also prevent simultaneous upload from another admin tab.
        if (typeof navigator !== 'undefined' && navigator.locks) {
            return await navigator.locks.request('kafak-admin-sync', { ifAvailable: true }, async lock => {
                if (!lock) return showToast('warning', 'Sync is already running in another tab.');
                return performConfirmedSync();
            });
        }
        return await performConfirmedSync();
    } catch (error) {
        console.error('Sync stopped:', error.message);
        showToast('error', 'Sync could not finish. Pending data was kept.');
    } finally {
        window.kafakSyncInProgress = false;
    }
}

function removeConfirmedQueueEntries(key, confirmed) {
    // Re-read storage after the response: edits added/changed during upload must survive.
    const remaining = JSON.parse(localStorage.getItem(key) || '[]');
    confirmed.forEach(item => {
        const serialized = JSON.stringify(item);
        const index = remaining.findIndex(current => JSON.stringify(current) === serialized);
        if (index !== -1) remaining.splice(index, 1);
    });
    if (remaining.length) localStorage.setItem(key, JSON.stringify(remaining));
    else localStorage.removeItem(key);
}

async function performConfirmedSync() {
    let pendingUpdates = JSON.parse(localStorage.getItem('pendingUpdates') || "[]");
    let pendingExpenses = JSON.parse(localStorage.getItem('pendingExpenses') || "[]");
    let pendingPostalTrackers = JSON.parse(localStorage.getItem('pendingPostalTrackers') || "[]");

    if (pendingUpdates.length === 0 && pendingExpenses.length === 0 && pendingPostalTrackers.length === 0) return;

    const btn = $('#syncModal button.btn-dark');
    btn.prop('disabled', true).html('<i class="fas fa-spinner fa-spin"></i> UPLOADING...');

    let jobs = [];
    const addJob = (key, entries, payload) => jobs.push({ key, entries, payload });

    // 1. COMBINED SYNC
    let bulkUpdates = pendingUpdates.filter(u => u.action !== 'paidNum' && u.action !== 'phones' && !u.deleteRefund);
    if (bulkUpdates.length > 0) {
        const batchSize = businessCommands ? 100 : bulkUpdates.length;
        for (let i = 0; i < bulkUpdates.length; i += batchSize) {
            const batch = bulkUpdates.slice(i, i + batchSize);
            addJob('pendingUpdates', batch, { action: 'bulkUpdateStatus', updates: batch });
        }
    }

    // 2. Refund Deletions
    let refundDeletions = pendingUpdates.filter(u => u.deleteRefund);
    refundDeletions.forEach(u => {
        addJob('pendingUpdates', [u], { action: 'deleteRefund', oid: u.oid });
    });

    // 3. Expenses Sync
    pendingExpenses.forEach(exp => {
        addJob('pendingExpenses', [exp], { action: 'addExpense', data: exp });
    });

    // 4. Paid Number Sync
    let paidNumUpdates = pendingUpdates.filter(u => u.action === 'paidNum');
    paidNumUpdates.forEach(u => {
        addJob('pendingUpdates', [u], { action: 'updatePaidNum', oid: u.oid, num: u.num });
    });

    // 🔥 5. NEW: Phones Sync
    let phoneUpdates = pendingUpdates.filter(u => u.action === 'phones');
    phoneUpdates.forEach(u => {
        addJob('pendingUpdates', [u], {
                action: 'updatePhoneNumbers',
                orderid: u.oid,
                phone: u.data.phone,
                whatsapp: u.data.whatsapp,
                altphone: u.data.altphone,
                paidNum: u.data.paidNum
        });
    });

    // 🔥 Postal Trackers Sync Logic
    if (pendingPostalTrackers.length > 0) {
        addJob('pendingPostalTrackers', pendingPostalTrackers, { action: 'addPostalTrackers', trackers: pendingPostalTrackers });
    }

    try {
        let failures = 0;
        const failureMessages = [];
        for (const job of jobs) {
            try {
                let result;
                if (businessCommands) result = await businessCommands.send(job.payload);
                else {
                    const response = await fetch(scriptURL, { method: 'POST', body: JSON.stringify(job.payload) });
                    if (!response.ok) throw new Error('HTTP ' + response.status);
                    result = await response.json();
                }
                const alreadyDeleted = job.payload.action === 'deleteRefund' && result.result === 'not_found';
                if (!alreadyDeleted && result.result !== 'success' && result.status !== 'success') throw new Error('Server did not confirm success');
                if (job.payload.action === 'bulkUpdateStatus' && Number(result.count) !== job.entries.length) {
                    throw new Error('Only part of the batch was confirmed');
                }
                removeConfirmedQueueEntries(job.key, job.entries);
                if (businessCommands) await businessCommands.acknowledge(job.payload);
            } catch (error) {
                failures++;
                failureMessages.push(String(error.message || 'Network error'));
                console.error('Sync not confirmed:', job.payload.action, error.message);
            }
        }
        scannedTrackers = JSON.parse(localStorage.getItem('pendingPostalTrackers') || '[]');
        const stillPending = ['pendingUpdates', 'pendingExpenses', 'pendingPostalTrackers']
            .some(key => JSON.parse(localStorage.getItem(key) || '[]').length > 0);
        if (!stillPending) bootstrap.Modal.getInstance(document.getElementById('syncModal'))?.hide();
        else renderSyncList();
        showToast(failures ? 'warning' : 'success', failures
            ? 'Not saved: ' + [...new Set(failureMessages)].join('; ') + '. Pending edits kept.'
            : stillPending ? 'Uploaded changes saved. New edits are still pending.' : 'Synced Successfully!');
        updateSyncButtonUI();
        fetchDashboardDataBg();
    } finally {
        btn.prop('disabled', false).html('<i class="fas fa-cloud-upload-alt me-2"></i> UPLOAD NOW');
    }
}

function discardLocalChanges() {
    confirmAction("ലോക്കൽ മാറ്റങ്ങൾ കളയണോ?", () => {
        localStorage.removeItem('pendingUpdates');
        filterOrders(false);
        updateSyncButtonUI();
        showToast("info", "Discarded");
    });
}



function printSingle(index) { runPrintLogic([{ value: index }]); }
// 🔥 SMART PRINT MANAGER (Fixes Hanging & Supports Both Tabs)
window.printSelected = async function (sourceTab = 'new') {

    // 1. Collect Candidates
    const printList = document.getElementById(sourceTab === 'printed' ? 'list-paid-printed' : 'list-paid-new');
    const belongsToPrintTab = o => o && o.Status === 'Paid' && Boolean(getMetaStatus(o.adminMeta).isPrinted) === (sourceTab === 'printed');
    let manualSelection = Array.from(printList?.querySelectorAll('.order-cb:checked:not(:disabled)') || [])
        .filter(cb => belongsToPrintTab(allOrders[cb.value]));
    let candidates = [];

    // A. മാന്വൽ ആയി ടിക്ക് ചെയ്തിട്ടുണ്ടെങ്കിൽ അത് മാത്രം എടുക്കുന്നു
    if (manualSelection.length > 0) {
        manualSelection.forEach(cb => {
            if (allOrders[cb.value]) candidates.push(allOrders[cb.value]);
        });
    }
    // B. ഒന്നും ടിക്ക് ചെയ്തിട്ടില്ലെങ്കിൽ, ആ ടാബിലുള്ള എല്ലാത്തിനെയും എടുക്കുന്നു
    else {
        candidates = allOrders.filter(o => {
            let meta = getMetaStatus(o.adminMeta);
            if (sourceTab === 'printed') {
                return o.Status === 'Paid' && meta.isPrinted; // Printed Tab
            } else {
                return o.Status === 'Paid' && !meta.isPrinted; // New Tab
            }
        });
    }

    if (candidates.length === 0) {
        showToast("warning", "No orders selected to print!");
        return;
    }

    // 2. SHOW PRINT MANAGER POPUP
    const { value: formValues } = await Swal.fire({
        title: '🖨️ Print Manager',
        html: `
            <div class="text-start bg-light p-3 rounded mb-3 border">
                <div class="d-flex justify-content-between align-items-center mb-1">
                    <span class="fw-bold text-dark">Selected Items:</span>
                    <span class="badge bg-primary rounded-pill fs-6">${candidates.length}</span>
                </div>
                <div class="text-muted small" style="font-size:11px;">
                    ${candidates.length > 50 ? '⚠️ High quantity! Select a limit to avoid hanging.' : 'Choose sort order and quantity.'}
                </div>
            </div>

            <div class="mb-3 text-start">
                <label class="fw-bold small text-muted text-uppercase" style="font-size:10px;">1. Sorting Order</label>
                <select id="print-sort" class="form-select shadow-none fw-bold text-dark mt-1">
                    <option value="oldest">Oldest First (പഴയത് ആദ്യം)</option>
                    <option value="newest">Newest First (പുതിയത് ആദ്യം)</option>
                </select>
            </div>

            <div class="mb-3 text-start">
                <label class="fw-bold small text-muted text-uppercase" style="font-size:10px;">2. Quantity Limit</label>
                <div class="input-group mt-1">
                    <input type="number" id="print-limit" class="form-control shadow-none fw-bold fs-5 text-center" 
                        value="${(manualSelection.length > 0) ? candidates.length : (candidates.length > 50 ? 50 : candidates.length)}" min="1" max="${candidates.length}">
                    <span class="input-group-text small text-muted">/ ${candidates.length}</span>
                </div>
            </div>
        `,
        showCancelButton: true,
        confirmButtonText: 'GENERATE LABELS',
        confirmButtonColor: '#000',
        cancelButtonText: 'Cancel',
        focusConfirm: false,
        preConfirm: () => {
            let limitVal = parseInt(document.getElementById('print-limit').value);
            if (!limitVal || limitVal < 1) {
                Swal.showValidationMessage('Please enter a valid quantity');
                return false;
            }
            return {
                sort: document.getElementById('print-sort').value,
                limit: limitVal
            };
        }
    });

    if (!formValues) return; // Cancelled

    // 3. PROCESS DATA (Sort & Slice)
    // ഇവിടെ വെച്ചാണ് ഹെവി പ്രോസസ്സിംഗ് നടക്കുന്നത് (യൂസർ കൺഫേം ചെയ്ത ശേഷം മാത്രം)

    // A. Sorting
    candidates.sort((a, b) => {
        let dateA = new Date(a.paidDate || a.timestamp);
        let dateB = new Date(b.paidDate || b.timestamp);
        return formValues.sort === 'oldest' ? dateA - dateB : dateB - dateA;
    });

    // B. Limiting (യൂസർ പറഞ്ഞ എണ്ണം മാത്രം എടുക്കുന്നു)
    let finalBatch = candidates.slice(0, formValues.limit);

    // 4. Run Print Logic
    runPrintLogic(null, finalBatch);
}


// 🔥 UPDATED: PRINT LABELS (Smart Loading Message & Zero Balance Skip)
function printProductBadge(order) {
    const includesCheruthen = order.items?.length ? order.items.some(item => item.product === 'Cheruthen') : order.product === 'Cheruthen';
    if (!includesCheruthen) return '';
    const items = order.items?.length ? order.items : [{ product: order.product || 'Vanthen', packGrams: order['Pack Grams'] || order.packGrams, quantity: parcelBottleCount(order) }];
    const grouped = new Map();
    for (const item of items) {
        const name = item.product === 'Vanthen' ? 'Wild' : item.product === 'Cheruthen' ? 'Stingless' : String(item.product || 'Honey');
        const grams = Number(item.packGrams) || (item.product === 'Cheruthen' ? 300 : item.product === 'Vanthen' ? 650 : 0);
        const quantity = Number(item.quantity);
        if (!Number.isSafeInteger(quantity) || quantity < 1) continue;
        const key = JSON.stringify([name, grams]);
        const prior = grouped.get(key);
        grouped.set(key, { name, grams, quantity: (prior?.quantity || 0) + quantity });
    }
    const escape = text => String(text).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
    const lines = [...grouped.values()].map(item => `${escape(item.name)}${item.grams ? ' ' + item.grams : ''} x ${item.quantity}`);
    return lines.length ? `<div class="product-pack-badge" style="font-size: 10px;background: #a000bb;color: #fff;padding: 2px 6px;border-radius: 3px;display: inline-block;margin-top: 16px;position: absolute;bottom: 135px;left: 150px;text-align: center;line-height: 13px;">${lines.join('<br>')}</div>` : '';
}

async function runPrintLogic(checkboxes, directData = null) {
    let ordersToPrint = [];

    if (directData) {
        ordersToPrint = directData;
    } else if (checkboxes) {
        checkboxes.forEach(cb => {
            if (allOrders[cb.value]) ordersToPrint.push(allOrders[cb.value]);
        });
        ordersToPrint.sort((a, b) => new Date(a.paidDate || a.timestamp) - new Date(b.paidDate || b.timestamp));
    }

    if (ordersToPrint.length === 0) return;

    // 🔥 1. Initial Message (Fetching message aadyame kanikkilla)
    Swal.fire({
        title: 'Generating Labels...',
        html: `Preparing orders...`,
        allowOutsideClick: false,
        didOpen: () => { Swal.showLoading(); }
    });

    let updates = JSON.parse(localStorage.getItem('pendingUpdates') || "[]");
    let isModified = false;

    let ordersNeedingTracking = [];
    ordersToPrint.forEach(o => {
        let s = String(o.state || '').toUpperCase().trim();
        let provider = String(o.provider || o.Courier_Provider || '').toUpperCase().trim();

        if (!provider || provider === 'COURIER' || provider === 'UNDEFINED') {
            if (s === 'KERALA') provider = 'INDIA POST';
            else provider = 'SPEED POST';
        }

        if (!o.tracking && (provider.includes('INDIA POST') || provider.includes('SPEED POST') || provider.includes('POST'))) {
            let type = provider.includes('SPEED') ? 'Speed' : 'Normal';
            ordersNeedingTracking.push({ oid: o.orderid, type: type });
        }
    });

    let autoTrackEnabled = true;
    let toggleEl = document.getElementById('auto-track-toggle');
    if (toggleEl && !toggleEl.checked) {
        autoTrackEnabled = false;
    }

    // 🔥 SPEED BOOST: ബാലൻസ് പൂജ്യം ആണെങ്കിൽ ട്രാക്കിങ് അസൈൻ ചെയ്യാൻ സെർവറിലേക്ക് റിക്വസ്റ്റ് അയക്കില്ല!
    if (window.trackingBalance && window.trackingBalance.fetched) {
        if (window.trackingBalance.normal <= 0) {
            ordersNeedingTracking = ordersNeedingTracking.filter(o => o.type !== 'Normal');
        }
        if (window.trackingBalance.speed <= 0) {
            ordersNeedingTracking = ordersNeedingTracking.filter(o => o.type !== 'Speed');
        }
    }

    // 🔥 2. ആവശ്യമെങ്കിൽ മാത്രം സെർവറിൽ പോകുന്നു (അപ്പോൾ മാത്രം Fetching എന്ന് കാണിക്കുന്നു)
    if (autoTrackEnabled && ordersNeedingTracking.length > 0) {
        if (Swal.getHtmlContainer()) {
            Swal.getHtmlContainer().innerHTML = `Fetching Tracking IDs...`;
        }

        try {
            let res = await adminServiceFetch(scriptURL, {
                method: 'POST',
                body: JSON.stringify({ action: 'assignTrackers', orders: ordersNeedingTracking })
            });
            let data = await res.json();

            if (data.result === 'success' && data.assigned && data.assigned.length > 0) {
                let assignedNormalCount = 0;
                let assignedSpeedCount = 0;

                data.assigned.forEach(assigned => {
                    let order = ordersToPrint.find(o => o.orderid === assigned.oid);
                    let globalOrder = allOrders.find(o => o.orderid === assigned.oid);

                    if (order) order.tracking = assigned.tracking;
                    if (globalOrder) globalOrder.tracking = assigned.tracking;

                    let existingIndex = updates.findIndex(u => u.oid === assigned.oid && u.action === 'tracking');
                    if (existingIndex > -1) {
                        updates[existingIndex].tracking = assigned.tracking;
                    } else {
                        updates.push({ oid: assigned.oid, action: 'tracking', tracking: assigned.tracking, status: (order ? order.Status : 'Paid'), time: new Date().getTime() });
                    }
                    isModified = true;

                    if (assigned.tracking.startsWith('E')) assignedSpeedCount++;
                    else assignedNormalCount++;
                });

                if (window.trackingBalance && window.trackingBalance.fetched) {
                    window.trackingBalance.normal = Math.max(0, window.trackingBalance.normal - assignedNormalCount);
                    window.trackingBalance.speed = Math.max(0, window.trackingBalance.speed - assignedSpeedCount);
                    if (typeof updateBalanceUI === 'function') updateBalanceUI();
                }
            }
        } catch (e) {
            console.log("Tracker assignment failed", e);
        }
    }

    if (Swal.getHtmlContainer()) {
        Swal.getHtmlContainer().innerHTML = `Processing <b>1</b> of <b>${ordersToPrint.length}</b>`;
    }

    const styles = document.getElementById('label-css').innerHTML;
    const tempDiv = document.createElement('div');
    tempDiv.style.position = 'absolute'; tempDiv.style.left = '-9999px';
    document.body.appendChild(tempDiv);

    const labelsData = [];

    for (let i = 0; i < ordersToPrint.length; i++) {
        const d = ordersToPrint[i];

        if (Swal.getHtmlContainer()) {
            Swal.getHtmlContainer().querySelector('b').innerText = i + 1;
        }

        let seqNum = (window.paidRankMap && window.paidRankMap[d.orderid]) ? window.paidRankMap[d.orderid] : (i + 1);

        let currentMeta = String(d.adminMeta || '');
        if (!currentMeta.includes('P')) {
            let printTimestamp = Date.now();
            let cleanMeta = currentMeta.replace(/(?:^|\s)P(_\d+)?(?=\s|$)/g, '').trim();
            let newMeta = window.addressPrintStock.mark(cleanMeta,d.Status,printTimestamp);
            d.adminMeta = newMeta;

            let existingIndex = updates.findIndex(u => u.oid === d.orderid && u.action === 'meta' && u.meta !== undefined);
            let trueOldMeta = (existingIndex > -1 && updates[existingIndex].oldMeta !== undefined) ? updates[existingIndex].oldMeta : currentMeta;

            let getContactCode = (m) => {
                if (m.includes('G')) return 'G';
                if (m.includes('A')) return 'A';
                if (m.includes('M')) return 'M';
                return 'W';
            };

            let oldContact = getContactCode(trueOldMeta);
            let newContact = getContactCode(newMeta);
            let oldFlags = trueOldMeta.replace(/[MWAG]/g, '');
            let newFlags = newMeta.replace(/[MWAG]/g, '');

            let isEffectivelySame = (oldContact === newContact) && (oldFlags === newFlags);

            if (isEffectivelySame) {
                if (existingIndex > -1) {
                    delete updates[existingIndex].meta;
                    delete updates[existingIndex].oldMeta;
                    if (updates[existingIndex].provider === undefined) {
                        updates.splice(existingIndex, 1);
                    }
                }
            } else {
                if (existingIndex > -1) {
                    updates[existingIndex].meta = newMeta;
                } else {
                    let provOnlyIndex = updates.findIndex(u => u.oid === d.orderid && u.action === 'meta');
                    if (provOnlyIndex > -1) {
                        updates[provOnlyIndex].meta = newMeta;
                        updates[provOnlyIndex].oldMeta = trueOldMeta;
                    } else {
                        updates.push({ oid: d.orderid, action: 'meta', meta: newMeta, oldMeta: trueOldMeta, status: d.Status, time: new Date().getTime() });
                    }
                }
            }
            isModified = true;
        }

        await new Promise((resolve) => {
            const qrNode = document.createElement('div');
            tempDiv.appendChild(qrNode);
            new QRCode(qrNode, { text: d.orderid, width: 90, height: 90, colorDark: "#000000", colorLight: "#ffffff", correctLevel: QRCode.CorrectLevel.H });

            let trackBarcodeSrc = '';
            if (d.tracking && typeof window.JsBarcode !== 'undefined') {
                const bcCanvas = document.createElement('canvas');
                tempDiv.appendChild(bcCanvas);
                try {
                    JsBarcode(bcCanvas, d.tracking, { format: "CODE128", displayValue: false, width: 2, height: 40, margin: 0 });
                    trackBarcodeSrc = bcCanvas.toDataURL("image/png");
                } catch (e) { console.error("Barcode Err:", e); }
                bcCanvas.remove();
            }

            setTimeout(() => {
                const canvas = qrNode.querySelector('canvas');
                let qrImgSrc = canvas ? canvas.toDataURL("image/png") : '';
                labelsData.push({ details: d, qrSrc: qrImgSrc, seqNum: seqNum, trackBarcodeSrc: trackBarcodeSrc });
                qrNode.remove();
                resolve();
            }, 50);
        });
    }

    document.body.removeChild(tempDiv);
    Swal.close();

    if (isModified) {
        localStorage.setItem('allOrdersCache', JSON.stringify(allOrders));
        localStorage.setItem('pendingUpdates', JSON.stringify(updates));
        if (typeof updateSyncButtonUI === 'function') updateSyncButtonUI();
        if (typeof renderTabs === 'function') filterOrders(false);
    }

    if(typeof updatePrintPrediction==='function')await updatePrintPrediction();
    const printWin = window.open('', 'AddressPrintWindow', 'width=600,height=800');

    if (!printWin) { showToast('warning', 'Allow the address print window, then retry.'); return; }
    // Keep a rounding allowance inside A6; start each subsequent label explicitly.
    let extraCss = `
        @media print {
            @page { size: 105mm 148mm; margin: 0mm; }
            html, body { width: 105mm; height: auto; min-height: 0; margin: 0; padding: 0; background: #fff; }
            .label-page { width: 105mm !important; height: 147.8mm !important; max-height: 147.8mm !important; margin: 0 !important; break-after: auto; page-break-after: auto; break-before: page; page-break-before: always; break-inside: avoid; page-break-inside: avoid; box-sizing: border-box; overflow: hidden; position: relative; }
            .label-page:first-child { break-before: auto; page-break-before: auto; }
        }
        * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; color-adjust: exact !important; }
    `;
    let htmlContent = `<html><head><title>KAFAK Print (${ordersToPrint.length})</title><link href="https://fonts.googleapis.com/css2?family=Anek+Malayalam:wght@100..800&display=swap" rel="stylesheet"><style>${styles} ${extraCss}</style></head><body>`;

    const fmtDate = (str, oid) => {
        if (!str) return "-";
        let dateObj = parseOrderDate(str, oid);
        if (isNaN(dateObj.getTime())) return "-";
        return KafakDates.format(dateObj);
    };

    labelsData.forEach((item) => {
        const d = window.KafakAddress?.normalize(item.details)||item.details;
        const seqNum = item.seqNum;

        const safe = (val) => String(val || '').toUpperCase();
        const bottleCount = parcelBottleCount(d);
        const includesCheruthen = d.items?.length ? d.items.some(item => item.product === 'Cheruthen') : d.product === 'Cheruthen';
        let qtyHTML = bottleCount > 1 ? `<div class="qty-text"${includesCheruthen ? ' style="color:#a000bb;"' : ''}>x${bottleCount}</div>` : '';
        const phoneIcon = `<svg width="30" height="30" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M20 15.5C18.75 15.5 17.55 15.3 16.43 14.93C16.08 14.82 15.69 14.9 15.43 15.16L13.23 17.36C10.42 15.92 8.08 13.58 6.64 10.77L8.84 8.57C9.1 8.31 9.18 7.92 9.07 7.57C8.7 6.45 8.5 5.25 8.5 4C8.5 3.45 8.05 3 7.5 3H4C3.45 3 3 3.45 3 4C3 13.39 10.61 21 20 21C20.55 21 21 20.55 21 20V16.5C21 15.95 20.55 15.5 20 15.5Z" fill="black"/><path d="M11.65 8.03C11.65 8.03 13.06 8.03 13.77 8.73C14.47 9.44 14.47 10.85 14.47 10.85M12 4.84C12 4.84 14.83 4.84 16.24 6.26C17.66 7.67 17.66 10.5 17.66 10.5M12.35 1.66C12.35 1.66 16.6 1.66 18.72 3.78C20.84 5.9 20.84 10.15 20.84 10.15" stroke="#008CFF" stroke-width="2" stroke-linecap="round"/></svg>`;

        let printPhone = d.phone;
        if (d.altphone && String(d.altphone).trim() !== String(d.phone).trim()) {
            printPhone += `, ${d.altphone}`;
        }

        let orderTime = fmtDate(d.timestamp, d.orderid);
        let statusStr = String(d.Status || d.status || 'Pending').trim().toLowerCase();
        let isPaid = ['paid', 'dispatched', 'delivered', 'completed'].includes(statusStr);
        let paidTimeHtml = isPaid ? `P: ${fmtDate(d.paidDate || d.timestamp, d.orderid)}` : `<span style="color:#dc2626;">P: No</span>`;

        let s = String(d.state || '').toUpperCase().trim();
        let stateDotHtml = '';
        if (s && s !== 'KERALA') {
            let dotColor = '#d63384';
            if (s.includes('LAK')) dotColor = '#0dcaf0';
            else if (s.includes('KARN')) dotColor = '#d97706';
            else if (s.includes('TAMIL') || s.includes('TN')) dotColor = '#795548';
            stateDotHtml = `<div style="position:absolute; top:22mm; right:6mm; width:10mm; height:10mm; border-radius:50%; background-color:${dotColor}; border: 1.5px solid #fff; box-shadow: 0 1px 3px rgba(0,0,0,0.3); z-index: 20;"></div>`;
        }

        let isResend = String(d.adminMeta || '').includes('R');
        let resendDotHtml = '';
        if (isResend) {
            resendDotHtml = `<div style="position:absolute; top:39mm; right:6mm; width:10mm; height:10mm; border-radius:50%; background-color:#dc2626; color:#fff; font-weight:900; font-size:16px; display:flex; align-items:center; justify-content:center; z-index: 20;">R</div>`;
        }

        let rawProvider = String(d.provider || d.Courier_Provider || '').toUpperCase().trim();

        if (!rawProvider || rawProvider === 'COURIER' || rawProvider === 'UNDEFINED') {
            if (s === 'KERALA') rawProvider = 'INDIA POST';
            else rawProvider = 'SPEED POST';
        }

        let printCourierText = rawProvider;
        let printCourierColor = "#9a9a9a";
        let printCourierBorder = "none";

        if (rawProvider.includes('INDIA POST')) {
            printCourierText = 'Parcel[C](1187359678)';
            printCourierColor = '#64748b';
        } else if (rawProvider.includes('SPEED POST')) {
            printCourierText = 'Speed[E](1187359678)';
            printCourierColor = '#dc2626';
            printCourierBorder = "1px dashed #dc2626";
        } else if (rawProvider.includes('SPEED SAFE')) {
            printCourierText = 'SPEED SAFE';
            printCourierColor = '#64748b';
        } else if (rawProvider.includes('DTDC')) {
            printCourierText = 'DTDC';
            printCourierColor = '#64748b';
        } else if (rawProvider === 'DIRECT') {
            printCourierText = 'DIRECT DELIVERY';
            printCourierColor = '#dc2626';
            printCourierBorder = "1px solid #dc2626";
        }



        let trackingBarcodeHtml = '';
        if (d.tracking) {
            let barcodeImg = item.trackBarcodeSrc ? `<img src="${item.trackBarcodeSrc}" style="width: 48mm;height: 7.4mm;display:block;margin:0 auto;" />` : '';
            let topLogoHtml = '';

            if (rawProvider.includes('SPEED POST')) {
                topLogoHtml = `<img src="images/ems_logo.png" style="width: 188px;height: 17px;margin-bottom: 2px;margin-top: -9px;" alt="EMS Speed Post" />`;
            } else {
                topLogoHtml = `
                    <img src="images/indiapostlogo.svg" style="position:absolute;top: -7px;right: 7px;height: 18px;" alt="India Post" />
                    <div style="font-size: 7px; font-weight: 800; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 3px; text-align:left; padding:0 5px;">Consignment ID</div>
                `;
            }

            trackingBarcodeHtml = `
            <div style="position:absolute;top:4mm;right:4mm;text-align:center;z-index:50;background-color: #ffffff;border: 1.5px solid #cbd5e1;border-radius: 6px;padding: 4px 10px;min-width: 50mm;">
                ${topLogoHtml}
                ${barcodeImg}
                <div style="font-size:11px; font-weight:900; letter-spacing:1px; font-family:monospace; color:#000; margin-top:2px;">${d.tracking}</div>
            </div>`;
        }

        htmlContent += `
        <div class="label-page">
            ${trackingBarcodeHtml}
            ${stateDotHtml}
            ${resendDotHtml}
            ${printProductBadge(d)}
            <div class="address-sec">
                <div class="to-label">To,</div>
                <div class="cust-name">${safe(d.name)}</div>
                <div class="cust-addr">${[d.house,d.place,d.postoffice].filter(v=>String(v||'').trim()).map(safe).join('<br>')}<br>${safe(d.district)}, ${safe(d.state)}</div>
                <div class="cust-pin">PIN: ${d.pincode}</div>
                <div class="cust-ph">PH: ${printPhone}</div>
            </div>
            
            <div class="meta-sec">
                <div class="qr-box"><img src="${item.qrSrc}"></div>
                <div class="qr-oid">${d.orderid}</div>
                ${qtyHTML}
            </div>
            
            <div class="contact-box">
                <div class="contact-icon">${phoneIcon}</div>
                <div class="contact-text"><span>7788990313, 9895082689</span>If unreachable, call or WhatsApp us</div>
            </div>
            
            <div class="fragile-sec"><img src="fragile.png" class="fragile-img" alt="Fragile"></div>
            
            <div class="from-sec">
                <span style="font-weight:bold; font-size:11px;">From,</span><br>
                <b>KAFAK LLP,</b> 10/174, Kunnathery,<br>Thaikkattukara P.O, Aluva - 683106,<br>
                Ernakulam District, Kerala, India.<br>Phone: 778899 0 313
            </div>

            <div style="position:absolute; bottom:9mm; right:5mm; font-size:10px; font-weight:800; color:#000; border:1px solid #000; padding:0px 3px; border-radius:4px;">
                #${seqNum}
            </div>

            <div style="position:absolute; bottom:5mm; left:5mm; font-size:8px; color:#888; font-weight:600; font-family:sans-serif;">
                O: ${orderTime}
            </div>

            <div style="position:absolute; bottom:5mm; right:5mm; font-size:8px; color:#888; font-weight:600; font-family:sans-serif; text-align:right;">
                ${paidTimeHtml}
            </div>

            <div style="position:absolute; bottom:4.5mm; left:50%; transform:translateX(-50%); font-size:9px; font-weight:800; color:${printCourierColor}; padding: 1px 6px; border-radius: 4px; letter-spacing: 0.5px; font-family: sans-serif; white-space: nowrap; background: #fff; border: ${printCourierBorder};">
                ${printCourierText}
            </div>

        </div>`;
    });

    htmlContent += `</body></html>`;
    const addressPrintUrl = URL.createObjectURL(new Blob([htmlContent.replace('<head>', '<head><base href="' + new URL('.', window.location.href).href + '">')], {type: 'text/html;charset=utf-8'}));
    printWin.location.href = addressPrintUrl;

    try {
        await new Promise((resolve, reject) => {
            const started = Date.now(), timer = setInterval(() => {
                if (printWin.closed) { clearInterval(timer); reject(Error('Address print window closed.')); return; }
                const images = [...printWin.document.images];
                if (printWin.location.href === addressPrintUrl && printWin.document.readyState === 'complete' && images.length >= labelsData.length && images.every(img => img.complete)) {
                    clearInterval(timer);
                    images.every(img => img.naturalWidth > 0) ? resolve() : reject(Error('Address label image did not load. Retry printing.'));
                } else if (Date.now() - started > 15000) {
                    clearInterval(timer); reject(Error('Address label is still loading. Retry printing.'));
                }
            }, 100);
        });
        await Promise.all([...printWin.document.images].map(img => typeof img.decode === 'function' ? img.decode() : Promise.resolve()));
        if (printWin.document.fonts?.ready) await Promise.race([printWin.document.fonts.ready, new Promise(resolve => setTimeout(resolve, 3000))]);
        printWin.focus();
        await new Promise(resolve => { setTimeout(resolve, 250); printWin.requestAnimationFrame(() => printWin.requestAnimationFrame(resolve)); });
        printWin.print();
    } catch (error) { showToast('warning', error.message); }
    finally { setTimeout(() => URL.revokeObjectURL(addressPrintUrl), 300000); }
}

// 🔥 SAFE DATE FORMATTER (Fixes missing function error for A6 Print)
window.formatDateSimple = function (dateObj, format) {
    if (!dateObj || isNaN(dateObj.getTime())) return "-";
    let y = dateObj.getFullYear();
    let m = String(dateObj.getMonth() + 1).padStart(2, '0');
    let d = String(dateObj.getDate()).padStart(2, '0');
    let mNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    let mShort = mNames[dateObj.getMonth()];

    if (format === "Y-m-d") return `${y}-${m}-${d}`;
    if (format === "d M Y") return `${dateObj.getDate()} ${mShort} ${y}`;
    if (format === "M Y") return `${mShort} ${y}`;
    if (format === "Y-m-d\\TH:i") {
        let h = String(dateObj.getHours()).padStart(2, '0');
        let min = String(dateObj.getMinutes()).padStart(2, '0');
        return `${y}-${m}-${d}T${h}:${min}`;
    }
    return `${y}-${m}-${d}`;
};


// Ensure editTracking is available
function editTracking(oid, currentVal, fromScanner = false) {
    Swal.fire({
        title: 'TRACKING ID',
        input: 'text',
        inputValue: currentVal,
        showCancelButton: true,
        confirmButtonText: 'SAVE'
    }).then((result) => {
        if (result.isConfirmed) {
            let trackNum = result.value.trim().toUpperCase();

            // 🔥 Skip Confirm ആക്കി (true), അതുകൊണ്ട് ഇനി "Change status to Dispatched?" എന്ന് ചോദിക്കില്ല
            updateOrder(oid, 'Dispatched', trackNum, true);

            // സ്കാനറിൽ നിന്നാണ് വരുന്നതെങ്കിൽ വീണ്ടും സ്കാനർ ഓൺ ആക്കാം
            if (fromScanner) {
                let order = allOrders.find(o => o.orderid === oid);
                showScanFeedback("TRACKING UPDATED ✅", order, trackNum, false, "Moved to Tracked Tab Successfully");

                scanStep = 1;
                setTimeout(() => { $('#scan-mode-title').text("SCAN NEXT ORDER QR"); }, 800);
                if (html5QrCode) html5QrCode.resume();
                isScanProcessing = false;
            }
        } else {
            // ക്യാൻസൽ അടിച്ചാൽ സ്കാനർ തിരികെ ഓൺ ആക്കുന്നു
            if (fromScanner && html5QrCode) {
                html5QrCode.resume();
                isScanProcessing = false;
            }
        }
    });
}

// 🔥 REVERT FROM TRACKED TO DISPATCHED
window.revertToDispatched = function (oid) {
    Swal.fire({
        title: 'Remove Tracking?',
        text: "ട്രാക്കിങ് നമ്പർ കളഞ്ഞ് പഴയ Dispatched ടാബിലേക്ക് മാറ്റണോ?",
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#ff9800',
        confirmButtonText: 'Yes, Remove It'
    }).then((result) => {
        if (result.isConfirmed) {
            // ട്രാക്കിങ് നമ്പർ ശൂന്യമാക്കി സേവ് ചെയ്യുന്നു (Dispatched സ്റ്റാറ്റസ് നിലനിർത്തുന്നു)
            updateOrder(oid, 'Dispatched', '', true);
            // Meta-യിൽ നിന്ന് 'T' (Tracked) കളയുന്നു
            updateAdminMeta(oid, 'tracked_revert', '');

            showToast('info', 'Moved back to Dispatched Tab!');
        }
    });
}

// 🔥 REVERT FROM DISPATCHED TO PAID (Smart Message)
window.revertToPrinted = function (oid) {
    Swal.fire({
        title: 'Revert to Paid?',
        text: "ഇത് വീണ്ടും Paid ടാബിലേക്ക് മാറ്റണോ? കൊടുത്ത ഡേറ്റും ട്രാക്കിങ്ങും മാഞ്ഞുപോകും.",
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#dc3545',
        confirmButtonText: 'Yes, Revert'
    }).then((result) => {
        if (result.isConfirmed) {
            // സ്റ്റാറ്റസ് തിരികെ Paid ആക്കുന്നു
            updateOrder(oid, 'Paid', null, true);

            // ഏത് ടാബിലേക്കാണ് പോയതെന്ന് നോക്കി കൃത്യമായ മെസ്സേജ് കാണിക്കുന്നു
            let order = allOrders.find(o => o.orderid === oid);
            let metaStr = String(order ? order.adminMeta : '');
            let isPrinted = metaStr.includes('P');

            if (isPrinted) {
                showToast('info', 'Moved back to Printed Tab!');
            } else {
                showToast('info', 'Moved back to Paid (New) Tab!');
            }
        }
    });
}


// 🔥 FIX: Select Only Enabled Checkboxes in Active Tab
function toggleSelectAll() {
    const checkboxes = Array.from(document.querySelectorAll('.tab-pane.active .order-cb:not(:disabled)')).filter(cb => cb.getClientRects().length > 0);
    if (checkboxes.length === 0) return;

    const isAllChecked = Array.from(checkboxes).every(cb => cb.checked);
    checkboxes.forEach(cb => cb.checked = !isAllChecked);

    const activeBtn = Array.from(document.querySelectorAll('.tab-pane.active .btn-select-all')).find(btn => btn.getClientRects().length > 0);
    if (activeBtn) {
        if (!isAllChecked) {
            activeBtn.classList.remove('btn-light', 'text-secondary');
            activeBtn.classList.add('btn-dark', 'text-white');
            activeBtn.innerHTML = '<i class="fas fa-check-square"></i> All';
        } else {
            activeBtn.classList.add('btn-light', 'text-secondary');
            activeBtn.classList.remove('btn-dark', 'text-white');
            activeBtn.innerHTML = '<i class="far fa-square"></i> All';
        }
    }
    checkSelectAllStatus();
}

function checkSelectAllStatus() {
    updateSelectAllButton();
    document.querySelectorAll('.tab-pane.active [class*="group-cb-"]').forEach(groupCb => {
        let match = groupCb.className.match(/group-cb-([a-zA-Z0-9_]+)/);
        if (match && match[1]) {
            let groupId = match[1];
            // ഡിസേബിൾ അല്ലാത്തവ മാത്രം നോക്കുന്നു
            let childCbs = document.querySelectorAll(`.tab-pane.active .cb-group-${groupId}:not([style*="display: none"]):not(:disabled)`);
            if (childCbs.length > 0) {
                let allChecked = Array.from(childCbs).every(cb => cb.checked);
                groupCb.checked = allChecked;
                groupCb.disabled = false;
            } else {
                groupCb.checked = false;
                groupCb.disabled = true; // ഗ്രൂപ്പിൽ എല്ലാം ഡിസേബിൾ ആണെങ്കിൽ ഹെഡറിലെ ചെക്ക്ബോക്സും ഡിസേബിൾ ആകും
            }
        }
    });
}

function updateSelectAllButton() {
    const activeBtn = Array.from(document.querySelectorAll('.tab-pane.active .btn-select-all')).find(btn => btn.getClientRects().length > 0);
    const checkboxes = Array.from(document.querySelectorAll('.tab-pane.active .order-cb:not(:disabled)')).filter(cb => cb.getClientRects().length > 0);

    if (!activeBtn || checkboxes.length === 0) return;

    const isAllChecked = Array.from(checkboxes).every(cb => cb.checked);

    if (isAllChecked) {
        activeBtn.classList.remove('btn-light', 'text-secondary');
        activeBtn.classList.add('btn-dark', 'text-white');
        activeBtn.innerHTML = '<i class="fas fa-check-square"></i> All';
    } else {
        activeBtn.classList.add('btn-light', 'text-secondary');
        activeBtn.classList.remove('btn-dark', 'text-white');
        activeBtn.innerHTML = '<i class="far fa-square"></i> All';
    }
}

window.toggleGroup = function (groupId, isChecked) {
    let cbs = document.querySelectorAll(`.tab-pane.active .cb-group-${groupId}:not([style*="display: none"]):not(:disabled)`);
    cbs.forEach(cb => cb.checked = isChecked);
    checkSelectAllStatus();
};


function formatFullDate(dateStr) {
    if (!dateStr) return "";
    const d = KafakDates.parse(dateStr);
    return KafakDates.format(d);
}

function getTimelineLabel(dateStr) {
    const d = KafakDates.parse(dateStr);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    if (d.toDateString() === today.toDateString()) return "Today";
    if (d.toDateString() === yesterday.toDateString()) return "Yesterday";

    return KafakDates.format(d,true);
}

document.addEventListener('click', function (e) {
    if (e.target.closest('button') || e.target.closest('a')) {
        const card = e.target.closest('.order-card');
        if (card) {
            document.querySelectorAll('.order-card').forEach(c => c.classList.remove('active-highlight'));
            card.classList.add('active-highlight');
        }
    }
});


function toggleCard(btn) {
    let card = btn.closest('.order-card');
    let fullView = card.querySelector('.full-card-view');
    if (fullView.style.display === 'none') {
        fullView.style.display = 'block';
        btn.innerHTML = '▲';
    } else {
        fullView.style.display = 'none';
        btn.innerHTML = '▼';
    }
}

// 🔥 Toggle Card Expand/Collapse
function toggleCardUI(cardElement) {
    let fullContent = cardElement.querySelector('.full-card-content');

    if (fullContent.style.display === 'none') {
        fullContent.style.display = 'block';
    } else {
        fullContent.style.display = 'none';
    }
}

// ✅ Helper: Confirm Dispatch Click
function confirmDispatchAction(oid, code) {
    updateOrder(oid, 'Dispatched');
    scanStep = 2;
    $('#scan-mode-title').text("NOW SCAN TRACKING BARCODE");

    let order = allOrders.find(o => o.orderid === oid);
    showScanFeedback("MARKED DISPATCHED ✅ SCAN BARCODE", order, code);

    html5QrCode.resume();
    isScanProcessing = false; // 🔥 Unlock Scanner for next scan
}

// 🔥 DYNAMIC DEFAULT COURIER FINDER (Hardcode ozhivakki Sheet-il ninnum edukkunnu)
function getDefaultCourierForState(stateName) {
    let s = String(stateName || 'KERALA').toUpperCase().trim();

    if (typeof courierRates !== 'undefined' && courierRates) {
        // ഷീറ്റിൽ നിന്നും വരുന്ന ഡാറ്റയിൽ DEFAULT ആയി സെറ്റ് ചെയ്ത കൊറിയർ ഏതാണെന്ന് നോക്കുന്നു
        let defObj = courierRates[`${s} DEFAULT`] || courierRates[`${s}_DEFAULT`] || courierRates[`${s}`] || courierRates['REST OF INDIA DEFAULT'] || courierRates['REST OF INDIA'];

        if (defObj) {
            if (defObj.provider) return String(defObj.provider).toUpperCase().trim();
            if (defObj.Provider) return String(defObj.Provider).toUpperCase().trim();
            if (defObj.name) return String(defObj.name).toUpperCase().trim();
        }
    }

    // ഡാറ്റ ലോഡ് ആയില്ലെങ്കിൽ മാത്രം വർക്ക് ആവുന്ന ഒരു ബാക്കപ്പ്
    return s === 'KERALA' ? 'INDIA POST' : 'SPEED POST';
}

function getZoneKey(stateName) {
    if (!stateName) return 'REST OF INDIA';
    let s = String(stateName).toUpperCase().trim();
    if (courierRates && courierRates[s]) return s;
    let zones = Object.keys(courierRates || {});
    for (let z of zones) {
        if (z.toUpperCase() === s) return z;
    }
    return 'REST OF INDIA';
}



function calculatePriceInfo(u, qty, state, provider) {
    // A historical order always displays its saved amounts. Current catalog
    // prices must never rewrite what an existing customer agreed to pay.
    const amount = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : null;
    let displayCharge = amount(u.Courier_Charge);
    let total = amount(u.Grand_Total) ?? amount(u.grandTotal);
    let basePrice = amount(u.Product_Amount);
    if (basePrice === null && total !== null && displayCharge !== null && total >= displayCharge) basePrice = Math.round((total - displayCharge) * 100) / 100;
    const pendingUpdates = JSON.parse(localStorage.getItem('pendingUpdates') || '[]');
    const meta = pendingUpdates.find(p => p.oid === u.orderid && p.action === 'meta' && p.charge !== undefined);
    if (meta) {
        displayCharge = amount(meta.charge);
        total = amount(meta.total);
        if (total === null && basePrice !== null && displayCharge !== null) total = Math.round((basePrice + displayCharge) * 100) / 100;
    }
    if (total === null && basePrice !== null && displayCharge !== null) total = Math.round((basePrice + displayCharge) * 100) / 100;
    const display = value => value === null ? '—' : String(value);
    return {
        total: total === null ? '—' : `₹${total}/-`,
        breakdownText: `<span class="text-muted" style="font-size:9px; margin-right:4px;">(${display(basePrice)} + ${display(displayCharge)})</span> ${total === null ? '—' : `₹${total}/-`}`
    };
}


// ==========================================
// 🔥 DASHBOARD LOGIC (INTERACTIVE CALENDAR WITH DOTS)
// ==========================================

let selectedDate = new Date();
let dashboardData = null;
let dashDatePicker = null;
let expDatePicker = null;
let txCalendarPicker = null;

// 1. Initialize Advanced Pickers
function initFlatpickrs() {
    if (!dashDatePicker) {
        dashDatePicker = flatpickr("#dash-date", {
            dateFormat: "d M Y",
            defaultDate: selectedDate,
            maxDate: "today",
            theme: "material_blue",
            disableMobile: true,
            onChange: function (selectedDates) {
                if (selectedDates[0]) {
                    selectedDate = selectedDates[0];
                    changeDashDate();
                }
            }
        });
    }

    if (!expDatePicker) {
        expDatePicker = flatpickr("#exp-date", {
            enableTime: true,
            dateFormat: "Y-m-d h:i K",
            defaultDate: new Date(),
            theme: "material_blue",
            time_24hr: false,
            disableMobile: true        // 🔥 FIX: ഇവിടെ false മാറ്റി true ആക്കി
        });
    }

    if (!txCalendarPicker) {
        txCalendarPicker = flatpickr("#tx-calendar", {
            inline: true,
            defaultDate: selectedDate,
            theme: "material_blue",
            onChange: function (selectedDates) {
                if (selectedDates[0]) {
                    selectedDate = selectedDates[0];
                    changeDashDate();
                }
            },
            onMonthChange: function (selectedDates, dateStr, instance) {
                // Fetch data when user swipes to previous month
                selectedDate = new Date(instance.currentYear, instance.currentMonth, 1);
                changeDashDate();
            },
            // 🔥 Inject Green & Red Dots
            onDayCreate: function (dObj, dStr, fp, dayElem) {
                if (!dashboardData || !dashboardData.monthTimeline) return;
                let dateKey = flatpickr.formatDate(dayElem.dateObj, "Y-m-d");
                let hasIncome = dashboardData.monthTimeline.income[dateKey];
                let hasExpense = dashboardData.monthTimeline.expense.some(e => e.date === dateKey);

                if (hasIncome || hasExpense) {
                    let dots = '<div class="activity-dots">';
                    if (hasIncome) dots += '<span class="dot-inc"></span>';
                    if (hasExpense) dots += '<span class="dot-exp"></span>';
                    dots += '</div>';
                    dayElem.innerHTML += dots;
                }
            }
        });
    }
}

// 🔥 1. ഡാഷ്‌ബോർഡ് ഡാറ്റ എടുക്കാൻ (Background Load - No Screen Block)
let dashboardRequestSerial = 0;
function fetchDashboardDataBg() {
    const requestSerial = ++dashboardRequestSerial;
    let y = selectedDate.getFullYear();
    let m = String(selectedDate.getMonth() + 1).padStart(2, '0');
    let d = String(selectedDate.getDate()).padStart(2, '0');
    let dateStr = `${y}-${m}-${d}`;

    // (ശ്രദ്ധിക്കുക: മെയിൻ ലോഡർ നമ്മൾ ഒഴിവാക്കി, പകരം changeDashDate-ലെ ഇൻലൈൻ ലോഡർ മാത്രം വർക്ക് ചെയ്യും)

    const dashboardQuery = new URLSearchParams({date:dateStr});
    if (businessApi) {
        for (const product of window.activeProducts) dashboardQuery.append('product',product);
        if (!window.activeProducts.size) dashboardQuery.append('product','');
    }
    const request = businessApi ? businessApi.request('/admin/dashboard?'+dashboardQuery) : fetch(`${scriptURL}?action=getDashboardData&date=${dateStr}`).then(res => res.json());
    request
        .then(res => {
            if (requestSerial !== dashboardRequestSerial) return;
            if (res.result === 'success') {
                dashboardData = res.data;
                renderDashboard();
            }
        }).catch(err => {
            if (requestSerial !== dashboardRequestSerial) return;
            console.error(err);
            $('#tx-details-area').html('<div class="text-center py-4 text-danger small"><i class="fas fa-exclamation-triangle"></i> Failed to load data. Please refresh.</div>');
        });
}

function openDashboard() {
    $('#drawer-overlay').fadeIn(200);
    $('#dashboard-drawer').addClass('open');

    let loggedUser = localStorage.getItem('kafakAdminUser') || 'Admin';
    let displayName = loggedUser.charAt(0).toUpperCase() + loggedUser.slice(1);

    $('.drawer-header h5').html(`<i class="fas fa-chart-line me-2 text-primary"></i>Accounts <span class="badge bg-dark bg-opacity-10 text-dark border border-secondary border-opacity-25 ms-1" style="font-size:10px; position:relative; top:-2px;">${displayName}</span>`);

    // 🔥 NEW: ഫിൽറ്ററുകൾ ഹെഡറിന്റെ താഴെ ലോഡ് ചെയ്യുന്നു
    renderProductFilters();

    initFlatpickrs();
    updateArrowUI();

    let formattedDate = flatpickr.formatDate(selectedDate, "d M Y");
    if (selectedDate.toDateString() === new Date().toDateString()) {
        formattedDate = "Today, " + formattedDate;
    }
    $('#dash-date').val(formattedDate).text(formattedDate);

    if (!dashboardData) fetchDashboardDataBg();
    else renderDashboard();
}


function closeDashboard() {
    $('#drawer-overlay').fadeOut(200);
    $('#dashboard-drawer').removeClass('open');
}

function updateArrowUI() {
    let today = new Date();
    today.setHours(0, 0, 0, 0);
    let checkD = new Date(selectedDate);
    checkD.setHours(0, 0, 0, 0);

    if (checkD >= today) {
        $('#btn-next-day').prop('disabled', true).css({ 'opacity': '0.3', 'cursor': 'not-allowed' });
    } else {
        $('#btn-next-day').prop('disabled', false).css({ 'opacity': '1', 'cursor': 'pointer' });
    }
}

function changeDate(days) {
    let newDate = new Date(selectedDate);
    newDate.setDate(newDate.getDate() + days);

    let today = new Date();
    today.setHours(0, 0, 0, 0);
    let checkD = new Date(newDate);
    checkD.setHours(0, 0, 0, 0);

    if (checkD > today) return;

    selectedDate = newDate;
    changeDashDate();
}

// 🔥 2. തീയതി മാറ്റുമ്പോൾ പഴയ ഡാറ്റ മായ്ക്കാൻ 
function changeDashDate() {
    if (dashDatePicker) dashDatePicker.setDate(selectedDate, false);
    if (expDatePicker) expDatePicker.setDate(selectedDate, false);
    if (txCalendarPicker) txCalendarPicker.setDate(selectedDate, false);

    updateArrowUI();

    let formattedDate = flatpickr.formatDate(selectedDate, "d M Y");
    if (selectedDate.toDateString() === new Date().toDateString()) {
        formattedDate = "Today, " + formattedDate;
    }
    $('#dash-date').val(formattedDate).text(formattedDate);

    $('#d-sales, #d-expense, #d-profit, #d-courier, #m-sales, #m-profit').text('...');

    // ലോഡിങ് ആനിമേഷൻ കൊടുക്കുന്നു
    $('#tx-details-area').html('<div class="text-center py-5 text-primary"><i class="fas fa-spinner fa-spin fs-2 mb-2"></i><br><span class="fw-bold small">Loading Data...</span></div>');

    // 🔥 പ്രധാനപ്പെട്ട മാറ്റം: തീയതി മാറ്റുമ്പോൾ താഴെയുള്ള പഴയ റിപ്പോർട്ടുകൾ ക്ലിയർ ചെയ്യുന്നു!
    $('#daybook-container, #detailed-overview-container, #yearly-overview-container, #material-stats-container, #extra-stats-container').remove();

    if (!$('#custom-expense-css').length) {
        $('<style id="custom-expense-css">')
            .html(`
            #expense-form input, #expense-form select, #expense-form textarea {
                border: 2px solid #ced4da !important;
                border-radius: 8px;
                padding: 10px;
                background-color: #f8f9fa;
                font-weight: 600;
                color: #333;
            }
            #expense-form input:focus, #expense-form select:focus, #expense-form textarea:focus {
                border-color: #0d6efd !important;
                background-color: #fff;
                box-shadow: 0 0 0 0.25rem rgba(13,110,253,.25);
            }
            `)
            .appendTo('head');
    }

    fetchDashboardDataBg();
}

// 🔥 SUPER DATE PARSER (Smart OID Detection to fix Month/Day swaps)
window.parseOrderDate = function (str) { return KafakDates.parse(str); };

// 🔥 UPDATE DASHBOARD MAIN CARDS (With Breakdown, JSON Fixes & Dynamic Product Filter)
window.renderDashboard = function () {
    if (!dashboardData) return;

    let mName = selectedDate.toLocaleString('en-US', { month: 'short' });
    let yName = selectedDate.getFullYear();

    $('#m-overview-title').text(`(${mName} ${yName})`);

    let mY = selectedDate.getFullYear();
    let mM = selectedDate.getMonth();
    let selDateStr = selectedDate.toDateString();

    let dSales = 0, dOrders = 0, dProductCost = 0, dCourierExp = 0, dOtherExp = 0;
    let trueIncome = 0, trueProductCost = 0, trueCourierExp = 0, trueTotalCourier = 0;
    let monthBottles = 0, yearBottles = 0;
    let monthOrders = 0, yearOrders = 0;

    let orderBreakdown = {};
    let costBreakdown = {};

    if (!businessApi) allOrders.forEach(o => {
        let status = String(o.Status || o.status || 'Pending').trim().toLowerCase();
        let isValidStatus = ['paid', 'dispatched', 'delivered', 'completed'].includes(status);
        if (!isValidStatus) return;

        let productType = (o.product || o.Product || defaultProductName()).trim();
        if (typeof window.activeProducts !== 'undefined' && !window.activeProducts.has(productType)) return;

        let pDateStr = o.paidDate || o['Paid Date'] || o.Paid_Date || o.timestamp || o.Date || o.date;
        // 🔥 CRITICAL FIX: o.orderid കൂടി നൽകി!
        let pDate = parseOrderDate(pDateStr, o.orderid);
        if (isNaN(pDate.getTime())) return;

        let oYear = pDate.getFullYear();
        let oMonth = pDate.getMonth();
        let isSelectedDay = (pDate.toDateString() === selDateStr);
        let qty = parseInt(o.quantity || o.Quantity) || 0;

        let amt = parseInt(o.grandTotal || o.Grand_Total) || 0;
        if (isNaN(amt) || amt <= 0) {
            let pInfo = calculatePriceInfo(o, qty, o.state || o.State, o.provider || o.Courier_Provider);
            amt = parseInt(pInfo.total.replace(/[^0-9]/g, '')) || 0;
        }

        let pCost = parseFloat(o.Product_Base_Cost || o.productBaseCost);
        let finalRowCost = (!isNaN(pCost) && pCost > 0) ? pCost : (qty * 330);

        if (isSelectedDay) {
            dSales += amt;
            dOrders++;
            dProductCost += finalRowCost;
        }

        if (oYear === mY) {
            yearOrders++;
            yearBottles += qty;

            if (oMonth === mM) {
                monthOrders++;
                monthBottles += qty;
                trueIncome += amt;

                let key = `₹${amt}`;
                if (!orderBreakdown[key]) orderBreakdown[key] = 0;
                orderBreakdown[key]++;

                trueProductCost += finalRowCost;

                if (qty > 0) {
                    let perBottleCost = finalRowCost / qty;
                    let cKey = `₹${Math.round(perBottleCost)}`;
                    if (!costBreakdown[cKey]) costBreakdown[cKey] = 0;
                    costBreakdown[cKey] += qty;
                }
            }
        }

        // കൊറിയർ ചിലവ് (Dispatched Date വെച്ച്)
        if (status !== 'paid') {
            let dDateStr = o['Dispatched Date'] || o.Dispatched_Date || o.dispatchedDate || o.timestamp || o.Date || o.date;
            // 🔥 CRITICAL FIX: o.orderid കൂടി നൽകി!
            let dDate = parseOrderDate(dDateStr, o.orderid);

            let actualC = parseFloat(o.actualCourierCost || o.Actual_Courier_Cost) || 0;
            let totalC = parseFloat(o.Courier_Charge || o.courierCharge) || 0;

            if (totalC <= 0) totalC = getCourierRate(o.state || o.State, o.provider || o.Courier_Provider, qty);
            if (actualC <= 0) actualC = getBaseCourierRate(o.state || o.State, o.provider || o.Courier_Provider, qty);

            if (!isNaN(dDate.getTime())) {
                if (dDate.toDateString() === selDateStr) {
                    dCourierExp += actualC;
                }
                if (dDate.getFullYear() === mY && dDate.getMonth() === mM) {
                    trueCourierExp += actualC;
                    trueTotalCourier += totalC;
                }
            }
        }
    });

    let trueOtherExp = 0;
    let monthMaterialExp = 0;
    let materialBreakdownArray = [];
    let expenseCategories = { "Food": 0, "Travel": 0, "Ads": 0, "Refund": 0, "Other": [] };

    if (dashboardData && dashboardData.monthTimeline && dashboardData.monthTimeline.expense) {
        dashboardData.monthTimeline.expense.forEach(e => {
            let eDate = parseOrderDate(e.date);
            let isSelectedDay = (eDate.toDateString() === selDateStr);
            let isSelectedMonth = (eDate.getFullYear() === mY && eDate.getMonth() === mM);

            let amt = Number(e.amount) || 0;
            if (amt <= 0) return;

            let catName = String(e.cat || '').toLowerCase();

            // ഡെയിലി ചിലവുകൾ
            if (isSelectedDay && catName !== 'salary' && !catName.includes('material') && catName !== 'refund') {
                dOtherExp += amt;
            }

            // മാസത്തെ ചിലവുകൾ
            if (isSelectedMonth) {
                if (catName.includes('material')) {
                    monthMaterialExp += amt;
                    materialBreakdownArray.push(amt);
                } else if (catName === 'salary') {
                    // Do nothing for Salary
                } else if (!e.isCourier) {
                    if (catName !== 'refund') trueOtherExp += amt;

                    if (catName.includes('food')) expenseCategories["Food"] += amt;
                    else if (catName.includes('travel') || catName.includes('transport')) expenseCategories["Travel"] += amt;
                    else if (catName.includes('ads') || catName.includes('marketing')) expenseCategories["Ads"] += amt;
                    else if (catName.includes('refund')) expenseCategories["Refund"] += amt;
                    else {
                        let note = e.vendor || e.desc || 'Office Exp';
                        expenseCategories["Other"].push(`₹${amt} (${note})`);
                    }
                }
            }
        });
    }

    if (businessApi) {
        const daily=dashboardData.summary.daily, monthly=dashboardData.summary.monthly, yearly=dashboardData.summary.yearly;
        const totals=dashboardData.monthlyReport.totals;
        dSales=daily.income; dOrders=daily.orders; dProductCost=daily.productCost; dCourierExp=daily.courier; dOtherExp=daily.other;
        trueIncome=totals.income; trueProductCost=totals.productCost; trueCourierExp=totals.courier; trueOtherExp=totals.other; monthMaterialExp=totals.material;
        trueTotalCourier=monthly.delivery; monthOrders=totals.orders; monthBottles=totals.units; yearOrders=yearly.orders; yearBottles=yearly.units;
    }

    let dTotalExpense = dProductCost + dCourierExp + dOtherExp;
    let dProfit = dSales - dTotalExpense;

    $('#d-sales').text('₹' + dSales.toLocaleString());
    $('#d-expense').text('₹' + dTotalExpense.toLocaleString());
    $('#d-courier').text('₹' + dCourierExp.toLocaleString());
    $('#d-profit').text('₹' + dProfit.toLocaleString());
    $('#d-orders').text(dOrders || 0);

    $('.helper-text-dash').remove();
    $('#d-profit').parent().append('<div class="helper-text-dash text-muted mt-1" style="font-size:9px;">(Sales - Courier - Exp)</div>');

    if (dProfit >= 0) {
        $('#d-profit').removeClass('text-danger').addClass('text-success');
        $('#d-status-text').text("Cash in Hand 🚀").css('color', '#2e7d32');
    } else {
        $('#d-profit').removeClass('text-success').addClass('text-danger');
        $('#d-status-text').text("Needs Attention 📉").css('color', '#dc3545');
    }

    window.currentMaterialBreakdownStr = materialBreakdownArray.length > 0 ? materialBreakdownArray.join(' + ') : '';
    window.currentExpenseCategories = expenseCategories;

    let totalExpenses = trueProductCost + trueCourierExp + trueOtherExp;
    let trueNetProfit = trueIncome - totalExpenses;

    window.currentLiveProfit = trueNetProfit;

    window.currentMonthStr = mName + " " + yName;
    window.currentIncome = trueIncome;
    window.currentProductCost = trueProductCost;
    window.currentCourier = trueCourierExp;
    window.currentOther = trueOtherExp;
    window.currentMaterial = monthMaterialExp;
    window.currentTotalCourier = trueTotalCourier;

    window.currentMonthOrders = monthOrders;
    window.currentMonthBottles = monthBottles;

    let breakdownArr = [];
    for (let a in orderBreakdown) {
        breakdownArr.push(`${a} x ${orderBreakdown[a]}`);
    }
    window.currentBreakdownStr = breakdownArr.join(', ');

    let costBreakdownArr = [];
    for (let c in costBreakdown) {
        costBreakdownArr.push(`${c} x ${costBreakdown[c]}`);
    }
    window.currentCostBreakdownStr = costBreakdownArr.join(', ');

    $('#sync-month-btn').remove();
    // Completed months are snapshotted automatically by Kafak Business.

    $('#m-sales').text('₹' + trueIncome.toLocaleString());
    $('#m-expense').text('₹' + totalExpenses.toLocaleString());
    $('#m-profit').text('₹' + trueNetProfit.toLocaleString());

    $('#m-sales').parent().append('<div class="helper-text-dash text-muted mt-1" style="font-size:9px;">(Delivered & Paid Orders Only)</div>');
    $('#m-expense').parent().append('<div class="helper-text-dash text-muted mt-1" style="font-size:9px;">(Bottle Cost + Full Courier + Other)</div>');
    $('#m-profit').parent().append('<div class="helper-text-dash text-muted mt-1" style="font-size:9px;">(True Business Net Profit)</div>');

    $('#extra-stats-container, #partner-shares-container, #material-stats-container').remove();

    let yearMaterialExp = 0;
    if (dashboardData && dashboardData.yearly && dashboardData.yearly.materialExp) {
        yearMaterialExp = dashboardData.yearly.materialExp;
    }

    let materialHtml = `
    <div id="material-stats-container" class="mt-4 mb-2 p-3 bg-secondary bg-opacity-10 border border-secondary border-opacity-25 rounded-4 shadow-sm">
        <div class="d-flex align-items-center gap-2 mb-2 pb-2 border-bottom border-secondary border-opacity-25">
            <div class="rounded-circle bg-secondary text-white d-flex justify-content-center align-items-center shadow-sm" style="width:28px;height:28px;font-size:12px;"><i class="fas fa-boxes"></i></div>
            <h6 class="fw-bold text-dark m-0" style="font-size:11px; letter-spacing:0.5px;">MATERIAL PURCHASES</h6>
        </div>
        <div class="d-flex justify-content-between align-items-end mt-1 pt-1">
            <div class="text-center w-50">
                <div style="font-size:9px;" class="text-muted fw-bold text-uppercase">This Month</div>
                <div class="fw-bold text-dark fs-5" style="line-height:1;">₹${monthMaterialExp.toLocaleString()}</div>
            </div>
            <div style="height:30px; width:1px; background:#adb5bd;"></div>
            <div class="text-center w-50">
                <div style="font-size:9px;" class="text-muted fw-bold text-uppercase">This Year</div>
                <div class="fw-bold text-dark fs-5" style="line-height:1;">₹${yearMaterialExp.toLocaleString()}</div>
            </div>
        </div>
    </div>
    `;

    let statsHtml = `
    <div id="extra-stats-container" class="row mb-3 px-1 mt-2">
        <div class="col-6 pe-2">
            <div class="bg-primary bg-opacity-10 border border-primary border-opacity-25 rounded-4 p-3 h-100 shadow-sm d-flex flex-column justify-content-between">
                <div class="d-flex align-items-center gap-2 mb-2">
                    <div class="rounded-circle bg-primary text-white d-flex justify-content-center align-items-center shadow-sm" style="width:28px;height:28px;font-size:12px;"><i class="fas fa-wine-bottle"></i></div>
                    <h6 class="fw-bold text-primary m-0" style="font-size:11px; letter-spacing:0.5px;">BOTTLES SOLD</h6>
                </div>
                <div class="d-flex justify-content-between align-items-end mt-1 pt-2 border-top border-primary border-opacity-25">
                    <div class="text-center w-50">
                        <div style="font-size:9px;" class="text-muted fw-bold text-uppercase">Month</div>
                        <div class="fw-bold text-dark fs-5" style="line-height:1;">${monthBottles}</div>
                    </div>
                    <div style="height:30px; width:1px; background:#bbd0ff;"></div>
                    <div class="text-center w-50">
                        <div style="font-size:9px;" class="text-muted fw-bold text-uppercase">Year</div>
                        <div class="fw-bold text-dark fs-5" style="line-height:1;">${yearBottles}</div>
                    </div>
                </div>
            </div>
        </div>
        <div class="col-6 ps-2">
            <div class="bg-warning bg-opacity-10 border border-warning border-opacity-50 rounded-4 p-3 h-100 shadow-sm d-flex flex-column justify-content-between">
                <div class="d-flex align-items-center gap-2 mb-2">
                    <div class="rounded-circle bg-warning text-dark d-flex justify-content-center align-items-center shadow-sm" style="width:28px;height:28px;font-size:12px;"><i class="fas fa-box-open"></i></div>
                    <h6 class="fw-bold text-dark m-0" style="font-size:11px; letter-spacing:0.5px;">TOTAL ORDERS</h6>
                </div>
                <div class="d-flex justify-content-between align-items-end mt-1 pt-2 border-top border-warning border-opacity-50">
                    <div class="text-center w-50">
                        <div style="font-size:9px;" class="text-muted fw-bold text-uppercase">Month</div>
                        <div class="fw-bold text-dark fs-5" style="line-height:1;">${monthOrders}</div>
                    </div>
                    <div style="height:30px; width:1px; background:#ffe08a;"></div>
                    <div class="text-center w-50">
                        <div style="font-size:9px;" class="text-muted fw-bold text-uppercase">Year</div>
                        <div class="fw-bold text-dark fs-5" style="line-height:1;">${yearOrders}</div>
                    </div>
                </div>
            </div>
        </div>
    </div>
    `;

    $('#tx-details-area').before(materialHtml + statsHtml);

    if (typeof txCalendarPicker !== 'undefined' && txCalendarPicker) txCalendarPicker.redraw();

    let dateKey = flatpickr.formatDate(selectedDate, "Y-m-d");
    if (typeof renderTransactionsForDate === 'function') renderTransactionsForDate(dateKey);

    if (typeof renderDayBookTable === 'function') renderDayBookTable();
    if (typeof renderDetailedMonthlyOverview === 'function') renderDetailedMonthlyOverview();
    if (typeof renderYearlyOverview === 'function') renderYearlyOverview();

    if (typeof renderPartnerList === 'function' && $('#partner-section').is(':visible')) {
        renderPartnerList();
    }
    if (typeof renderLiveStockTracker === 'function') renderLiveStockTracker();
}

// 🔥 RENDER TRANSACTIONS FOR SELECTED DATE (WITH COURIER GROUPING FIX)
function renderTransactionsForDate(dateStr) {
    if (!dashboardData || !dashboardData.monthTimeline) return;

    let tl = dashboardData.monthTimeline;
    let inc = tl.income[dateStr];
    let rawExps = tl.expense.filter(e => e.date === dateStr);

    // 🔥 FIX: കൊറിയർ ചാർജുകൾ ഒരൊറ്റ ലൈനിൽ കൂട്ടിക്കാണിക്കാൻ (Grouping)
    let exps = [];
    let totalCourier = 0;

    rawExps.forEach(e => {
        if (e.isCourier) totalCourier += e.amount;
        else exps.push(e);
    });

    // കൊറിയർ ഉണ്ടെങ്കിൽ അത് എക്സ്പെൻസ് ലിസ്റ്റിന്റെ ആദ്യം വെക്കുന്നു
    if (totalCourier > 0) {
        exps.unshift({ isCourier: true, amount: totalCourier, desc: "Courier Charges", cat: "Auto-calculated" });
    }

    let dateLabel = getTimelineLabel(dateStr);
    if (dateLabel !== "Today" && dateLabel !== "Yesterday") {
        dateLabel = flatpickr.formatDate(KafakDates.parse(dateStr), "d M Y");
    }

    let html = `<div class="d-flex align-items-center mb-2 px-1"><h6 class="fw-bold small text-dark m-0">${dateLabel}'s Activity</h6></div>`;

    if (!inc && exps.length === 0) {
        html += `<div class="text-center py-4 bg-white border rounded-4 shadow-sm text-muted small" style="border-style:dashed !important;">No activity on this date.</div>`;
    }

    if (inc) {
        html += `
        <div class="d-flex justify-content-between align-items-center p-3 mb-2 bg-white border border-success border-opacity-25 rounded-4 shadow-sm">
            <div class="d-flex align-items-center gap-3">
                <div class="rounded-circle d-flex align-items-center justify-content-center bg-success bg-opacity-10 text-success" style="width:35px; height:35px; font-size:16px;">🍯</div>
                <div>
                    <div class="small fw-bold text-dark mb-1">Sales Income</div>
                    <div class="text-muted" style="font-size:10px;">${inc.bottles} bottles sold</div>
                </div>
            </div>
            <div class="fw-bold text-success fs-6">+₹${inc.amount.toLocaleString()}</div>
        </div>`;
    }

    if (exps.length > 0) {
        exps.forEach(item => {
            let descText = item.desc || item.cat || 'Expense';
            if (item.vendor && item.vendor !== 'Auto') descText += ` (${item.vendor})`;
            if (item.isCourier) descText = "Courier Charges";

            let icon = item.isCourier ? '🚚' : '📦';
            if (!item.isCourier && item.cat === 'Salary') icon = '👤';

            // 🔥 FIX: റീഫണ്ട് ആണെങ്കിൽ പൈസ പോകുന്ന ഐക്കൺ കാണിക്കാൻ
            if (!item.isCourier && item.cat === 'Refund') icon = '💸';

            let proofBtn = '';
            if (item.proof && String(item.proof).trim() !== "") {
                proofBtn = `<button onclick="viewReceipt('${item.proof}')" class="btn btn-sm btn-light border py-0 px-2 ms-1" style="font-size:10px; border-radius:6px;"><i class="fas fa-image text-primary"></i></button>`;
            }

            // 🔥 FIX: 'undefined' മാറ്റി 'Auto-calculated' ആക്കുന്നു
            let subText = item.isCourier ? "Auto-calculated" : item.cat;

            // 🔥 Edit ബട്ടൺ (യാന്ത്രികമായി കാൽക്കുലേറ്റ് ചെയ്ത കൊറിയർ ചാർജ് അല്ലാത്തവയ്ക്കും, ID ഉള്ളവയ്ക്കും മാത്രം)
            let editBtn = '';
            if (!item.isCourier && item.id) {
                editBtn = `<i class="fas fa-edit text-primary ms-3" style="cursor:pointer; font-size:16px;" onclick="showAddExpenseModal('${item.id}')" title="Edit Expense"></i>`;
            }

            html += `
            <div class="d-flex justify-content-between align-items-center p-3 mb-2 bg-white border border-danger border-opacity-25 rounded-4 shadow-sm">
                <div class="d-flex align-items-center gap-3">
                    <div class="rounded-circle d-flex align-items-center justify-content-center bg-danger bg-opacity-10 text-danger" style="width:35px; height:35px; font-size:14px;">${icon}</div>
                    <div>
                        <div class="small fw-bold text-dark mb-1 d-flex align-items-center flex-wrap">${descText} ${proofBtn}</div>
                        <div class="text-muted" style="font-size:10px;">${subText}</div>
                    </div>
                </div>
                <div class="d-flex align-items-center">
                    <div class="fw-bold text-danger fs-6">-₹${item.amount.toLocaleString()}</div>
                    ${editBtn}
                </div>
            </div>`;
        });
    }

    $('#tx-details-area').html(html);
}

// 🔥 NEW: Receipt കാണാനുള്ള ഫംഗ്‌ഷൻ (Google Drive Image Fix)
window.viewReceipt = function (url) {
    let imgUrl = url;

    // ഗൂഗിൾ ഡ്രൈവ് വ്യൂ ലിങ്കിനെ നേരിട്ടുള്ള ഇമേജ് ലിങ്ക് ആക്കി മാറ്റുന്നു
    let match = url.match(/\/d\/([a-zA-Z0-9_-]+)/);
    if (match && match[1]) {
        imgUrl = `https://drive.google.com/uc?export=view&id=${match[1]}`;
    }

    Swal.fire({
        title: 'Bill / Receipt',
        imageUrl: imgUrl,
        imageAlt: 'Loading Image...',
        width: '90%',
        padding: '10px',
        showCloseButton: true,
        showConfirmButton: false,
        customClass: { image: 'rounded-3 shadow-sm' },
        didOpen: () => {
            // ഡ്രൈവ് പെർമിഷൻ കാരണം ഇമേജ് ലോഡ് ആയില്ലെങ്കിൽ, നേരിട്ട് പുതിയ ടാബിൽ തുറക്കും
            const img = Swal.getImage();
            if (img) {
                img.onerror = () => {
                    Swal.close();
                    window.open(url, '_blank');
                };
            }
        }
    });
}






// 🔥 REFUND TOGGLE & AUTO-FILL LOGIC
window.handleRefundToggle = function (oid, index) {
    let btn = $(`#ref-btn-${oid}`);

    // 1. CLEAR LOGIC: ബട്ടൺ ഓൾറെഡി ആക്റ്റീവ് ആണെങ്കിൽ ഫോം ക്ലിയർ ചെയ്യുന്നു
    if (btn.hasClass('active-refund')) {
        clearRefundForm();
        return;
    }

    // 2. CONFIRMATION: റീഫണ്ട് പ്രോസസ്സ് തുടങ്ങുന്നതിന് മുൻപ് ചോദിക്കുന്നു
    confirmAction(`Order ${oid} റീഫണ്ട് ചെയ്യണോ?`, () => {
        let order = allOrders.find(item => item.orderid === oid);
        if (!order) return;

        // പഴയ ആക്റ്റീവ് ബട്ടണുകൾ മാറ്റുന്നു
        $('.btn-refund-icon').removeClass('active-refund');
        // ഈ ബട്ടൺ ഹൈലൈറ്റ് ചെയ്യുന്നു
        btn.addClass('active-refund');

        // എമൗണ്ട് കണക്കാക്കുന്നു
        let priceInfo = calculatePriceInfo(order, order.quantity, order.state, order.provider || order.Courier_Provider);
        let amount = Number(order.Grand_Total ?? order.grandTotal ?? priceInfo.total.replace(/[^0-9.]/g, ''));
        if (!Number.isFinite(amount) || amount < 0) { showToast('error', 'Refund amount could not be verified.'); return; }
        openDashboard();

        // Add Expense ടാബിലേക്ക് മാറുന്നു
        let tabTrigger = new bootstrap.Tab(document.querySelector('#tab-expense'));
        tabTrigger.show();

        // ഫോം ഫിൽ ചെയ്യുന്നു
        setTimeout(() => {
            $('#expense-form input[name=refundOrderId]').val(order.orderid);
            $('#exp-category').val('Refund');
            $('#exp-vendor').val(order.name + " (Ref #" + order.orderid + ")");
            $('#exp-amount').val(Number(amount).toFixed(2));
            $('#exp-desc').val("Refund for Order " + order.orderid);

            // വിഷ്വൽ ഇൻഡിക്കേഷൻ
            $('#expense-form').css('border', '2px solid #dc2626').css('padding', '10px').css('border-radius', '15px');

            showToast('info', 'Refund details filled! 💸');
        }, 300);
    });
};

// 🔥 ഫോം ക്ലിയർ ചെയ്യാനുള്ള ഫംഗ്‌ഷൻ
window.clearRefundForm = function () {
    $('.btn-refund-icon').removeClass('active-refund');
    $('#expense-form')[0].reset();
    $('#exp-category').val('Materials');
    $('#expense-form').css('border', 'none');

    // ടാബ് തിരികെ ഓവർവ്യൂവിലേക്ക് മാറ്റുന്നു (ഓപ്ഷണൽ)
    let tabTrigger = new bootstrap.Tab(document.querySelector('#tab-overview'));
    tabTrigger.show();

    showToast('info', 'Form cleared and reset ✅');
};

// Helper: Offline Save
function saveExpenseOffline(formData, selectedD) {
    let pendingExp = JSON.parse(localStorage.getItem('pendingExpenses') || "[]");
    pendingExp.push(formData);
    localStorage.setItem('pendingExpenses', JSON.stringify(pendingExp));

    showToast('info', 'Saved Offline! 📶 Sync later.');
    updateSyncButtonUI();
    resetExpenseForm(selectedD);
}

// Helper: Form Reset
function resetExpenseForm(selectedD) {
    $('#expense-form')[0].reset();
    $('#exp-category').val('Materials');
    $('#partner-section').hide();
    $('#exp-vendor').prop('readonly', false).val('').attr('placeholder', 'Vendor Name / Person');
    $('#exp-amount').val(''); // 🔥 NEW: Amount Blank ആക്കുന്നു!
    $('.partner-card').removeClass('selected');
    $('.partner-card .check-icon').attr('class', 'far fa-circle text-muted check-icon');

    // 🔥 FIX: Reset cheyyumpozhum exact ippozhathe time varan
    if (expDatePicker) expDatePicker.setDate(new Date(), false);

    // ഇന്റർനെറ്റ് ഉണ്ടെങ്കിൽ മാത്രം ഡാഷ്‌ബോർഡ് ഡാറ്റ റിഫ്രഷ് ചെയ്യാൻ ശ്രമിക്കുക
    if (navigator.onLine) {
        fetchDashboardDataBg();
    }

    $('#tab-overview').click();
}

function togglePartnerSelect() {
    let cat = $('#exp-category').val();
    if (cat === 'Salary') {
        $('#partner-section').slideDown();
        $('#exp-vendor').prop('readonly', true).attr('placeholder', 'Select Partner above');
    } else {
        $('#partner-section').slideUp();
        $('#exp-vendor').prop('readonly', false).val('').attr('placeholder', 'Vendor Name / Person');
    }
}





function selectPartner(name, amount) {
    $('.partner-card').removeClass('selected');
    $('.partner-card .check-icon').attr('class', 'far fa-circle text-muted check-icon');
    $(event.currentTarget).addClass('selected');
    $(event.currentTarget).find('.check-icon').attr('class', 'fas fa-check-circle text-success check-icon');
    $('#exp-vendor').val(name);
    if (amount !== undefined) {
        $('#exp-amount').val(Number(amount).toFixed(2));
    }
}


// 📸 IMAGE COMPRESSION
function compressImage(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = (event) => {
            const img = new Image();
            img.src = event.target.result;
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const MAX_WIDTH = 800; // Resize to 800px
                const scaleSize = MAX_WIDTH / img.width;
                canvas.width = MAX_WIDTH;
                canvas.height = img.height * scaleSize;

                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

                const dataUrl = canvas.toDataURL('image/jpeg', 0.6); // 60% Quality
                resolve({ data: dataUrl, name: "Proof_" + Date.now() + ".jpg" });
            };
            img.onerror = (err) => reject(err);
        };
        reader.onerror = (err) => reject(err);
    });
}

// ==========================================
// 📷 SCANNER LOGIC (BIG UI & SMART FEEDBACK)
// ==========================================

function startScanner(mode, oid = null) {
    scanMode = mode;

    // 🔥 NEW: Individual Scan Logic
    if (mode === 'tracking_single' && oid) {
        scanStep = 2;
        tempOid = oid;
        $('#scan-mode-title').text("SCAN COURIER BARCODE");
    } else {
        scanStep = (mode === 'tracking') ? 1 : 0;
        tempOid = null;
        $('#scan-mode-title').text(mode === 'verify' ? "SCAN QR TO VERIFY" : (mode === 'dispatch' ? "SCAN QR (Dispatch)" : "SCAN BARCODE"));
    }

    $('#scanner-modal').css('display', 'flex');
    $('#scan-result-box').hide();
    $('#scan-info-text').html('');
    $('#scan-status-text').text('');

    let boxConfig = (mode.includes('tracking')) ? { width: 300, height: 150 } : { width: 250, height: 250 };

    history.pushState(null, null, location.href);
    window.onpopstate = function () { stopScanner(); };

    if (html5QrCode) {
        try { html5QrCode.stop().then(() => initHtml5Scanner(boxConfig)); }
        catch (e) { initHtml5Scanner(boxConfig); }
    } else {
        initHtml5Scanner(boxConfig);
    }
}

function initHtml5Scanner(config) {
    html5QrCode = new Html5Qrcode("reader");
    // 🔥 fps: 10 എന്നുള്ളത് fps: 30 ആക്കി വേഗത കൂട്ടി
    html5QrCode.start({ facingMode: "environment" }, { fps: 30, qrbox: config }, onScanSuccess)
        .catch(err => { $('#scanner-modal').hide(); alert("Camera Error"); });
}

function stopScanner() {
    if (html5QrCode) {
        html5QrCode.stop().then(() => {
            html5QrCode.clear();
            $('#scanner-modal').hide();
        }).catch(err => { $('#scanner-modal').hide(); });
    } else {
        $('#scanner-modal').hide();
    }
    window.onpopstate = null;
}

// 🔥 NEW MANUAL ENTRY FUNCTION FOR SCANNER (Without closing scanner)
window.enterTrackingManually = function (oid) {
    if (html5QrCode) html5QrCode.pause(); // ക്യാമറ താൽക്കാലികമായി നിർത്തുന്നു

    Swal.fire({
        title: 'TRACKING ID',
        input: 'text',
        inputPlaceholder: 'Type tracking number here...',
        showCancelButton: true,
        confirmButtonText: 'SAVE'
    }).then((result) => {
        if (result.isConfirmed && result.value.trim() !== '') {
            let trackNum = result.value.trim().toUpperCase();
            let order = allOrders.find(o => o.orderid === oid);

            // 1. സ്കാനർ ക്ലോസ് ചെയ്യാതെ തന്നെ സ്ക്രീനിൽ Success മെസ്സേജ് കാണിക്കുന്നു (ബാക്കി സ്കാനിങ് പോലെ തന്നെ)
            showScanFeedback("TRACKING SAVED ✅", order, trackNum, false, "Manually added to Tracked Tab");

            // 2. ബാക്ക്ഗ്രൗണ്ടിൽ ഡാറ്റ സേവ് ചെയ്യുന്നു
            setTimeout(() => {
                updateOrder(oid, 'Dispatched', trackNum, true);
                updateAdminMeta(oid, 'tracked', 'T');
            }, 50);

            // 3. സ്കാനർ ക്ലോസ് ചെയ്യാതെ അടുത്ത ഓർഡർ QR സ്കാൻ ചെയ്യാൻ റെഡിയാക്കുന്നു
            scanStep = 1;
            setTimeout(() => { $('#scan-mode-title').text("SCAN NEXT ORDER QR"); }, 800);
            setTimeout(() => { if (html5QrCode) html5QrCode.resume(); isScanProcessing = false; }, 800);

        } else {
            // ക്യാൻസൽ അടിച്ചാൽ ക്യാമറ വീണ്ടും ഓൺ ആകാൻ
            if (html5QrCode) html5QrCode.resume();
            isScanProcessing = false;
        }
    });
};

// 🔥 FAST SCANNING & LOW DELAY LOGIC (INSTANT UI UPDATE)
function onScanSuccess(decodedText) {
    if (isScanProcessing) return;
    isScanProcessing = true;
    playBeep();

    // 📦 MODE 1: DISPATCH (QR Only)
    if (scanMode === 'dispatch') {
        if (decodedText.startsWith("ORD-") || decodedText.startsWith("K-")) {
            let order = allOrders.find(o => o.orderid === decodedText);

            if (!order) {
                showScanFeedback("ORDER NOT FOUND ❌", null, decodedText, true);
            }
            else if (order.Status === 'Dispatched') {
                showScanFeedback("ALREADY DISPATCHED ⚠️", order, decodedText, true, "Already moved to Dispatched Tab");
            }
            else {
                // 🔥 1. Screen-il udan thanne kanikkunnu
                showScanFeedback("MOVED TO DISPATCHED ✅", order, decodedText, false);

                // 🔥 2. Background-il save cheyyunnu (Delay aakkiyal UI block aavilla)
                setTimeout(() => {
                    updateOrder(decodedText, 'Dispatched', null, true);
                }, 50);
            }
        } else {
            showScanFeedback("INVALID QR CODE ❌", null, decodedText, true);
        }

        html5QrCode.pause();
        setTimeout(() => { html5QrCode.resume(); isScanProcessing = false; }, 800);
    }

    // 🚚 MODE 2: TRACKING (Dual Scan & Individual Scan)
    else if (scanMode === 'tracking' || scanMode === 'tracking_single') {

        // 👉 STEP 1: SCAN ORDER QR (Only for bulk mode)
        if (scanStep === 1) {
            if (decodedText.startsWith("ORD-") || decodedText.startsWith("K-")) {
                tempOid = decodedText;
                let order = allOrders.find(o => o.orderid === tempOid);

                if (!order) {
                    showScanFeedback("ORDER NOT FOUND ❌", null, decodedText, true);
                    setTimeout(() => { isScanProcessing = false; }, 1000);
                }
                else {
                    scanStep = 2;
                    let msg = (order.Status === 'Dispatched') ? "UPDATE TRACKING BARCODE" : "NOW SCAN COURIER BARCODE";

                    let manualBtnHtml = `<div class="mt-3"><button onclick="enterTrackingManually('${tempOid}')" class="btn btn-dark w-100 fw-bold shadow-sm" style="border-radius:10px; font-size:12px; padding:10px;"><i class="fas fa-keyboard me-2 text-warning"></i>TYPE MANUALLY</button></div>`;

                    let subMsg = ((order.Status === 'Dispatched') ? "Order is already dispatched. Scanning to update tracking." : "Ready to link Tracking ID") + manualBtnHtml;

                    $('#scan-mode-title').text(msg);
                    showScanFeedback("QR DETECTED ✅", order, decodedText, false, subMsg);

                    // 🔥 ഡിലേ കൂട്ടി നൽകി (1.2 സെക്കൻഡ് കാത്തിരുന്ന ശേഷം മാത്രം അടുത്ത സ്കാൻ എടുക്കും)
                    html5QrCode.pause();
                    setTimeout(() => { html5QrCode.resume(); isScanProcessing = false; }, 1200);
                }
            } else {
                // QR അല്ലാത്തത് സ്കാൻ ചെയ്താൽ കാണിക്കുന്ന എറർ ഡിലേ കൂട്ടി (ആദ്യമേ എറർ വരില്ല)
                setTimeout(() => { isScanProcessing = false; }, 800);
            }
        }

        // 👉 STEP 2: SCAN BARCODE (For both modes)
        else if (scanStep === 2) {
            let currentOrder = allOrders.find(o => o.orderid === tempOid);

            // വീണ്ടും QR കോഡ് സ്കാൻ ചെയ്താലോ, അല്ലെങ്കിൽ ബാർകോഡിന്റെ ഫോർമാറ്റിൽ അല്ലാത്തത് സ്കാൻ ചെയ്താലോ
            if (decodedText.startsWith("ORD-") || decodedText.startsWith("K-")) {

                // 🔥 TYPE MANUALLY ബട്ടൺ ചുവന്ന തീമിൽ ഉണ്ടാക്കുന്നു
                let manualBtnHtml = `<div class="mt-3"><button onclick="if(html5QrCode) html5QrCode.pause(); enterTrackingManually('${tempOid}')" class="btn btn-danger w-100 fw-bold shadow-sm" style="border-radius:10px; font-size:12px; padding:10px; border: 2px solid #b91c1c;"><i class="fas fa-keyboard me-2 text-white"></i>TYPE TRACKING ID</button></div>`;

                let subMsg = "Please scan the shipping barcode (Not QR)<br>Or type it manually." + manualBtnHtml;

                // കസ്റ്റമർ ഡീറ്റെയിൽസും ഈ പുതിയ ബട്ടണും ചേർത്ത് ചുവന്ന അലർട്ട് കാണിക്കുന്നു
                showScanFeedback("SCAN BARCODE (NOT QR) ⚠️", currentOrder, decodedText, true, subMsg);

                // വീണ്ടും സ്കാൻ ചെയ്യാൻ അല്പം ഡിലേ കൊടുക്കുന്നു
                html5QrCode.pause();
                setTimeout(() => { html5QrCode.resume(); isScanProcessing = false; }, 1500);
            }
            else {
                let duplicateOrder = allOrders.find(o => o.tracking === decodedText && o.orderid !== tempOid);

                if (duplicateOrder) {
                    let manualBtnHtml = `<div class="mt-3"><button onclick="if(html5QrCode) html5QrCode.pause(); enterTrackingManually('${tempOid}')" class="btn btn-danger w-100 fw-bold shadow-sm" style="border-radius:10px; font-size:12px; padding:10px; border: 2px solid #b91c1c;"><i class="fas fa-keyboard me-2 text-white"></i>TYPE TRACKING ID</button></div>`;
                    let errorMsg = `Duplicate! Assigned to: <b>${duplicateOrder.name} (${duplicateOrder.phone})</b>` + manualBtnHtml;

                    showScanFeedback("BARCODE ALREADY USED ⚠️", currentOrder, decodedText, true, errorMsg);

                    html5QrCode.pause();
                    setTimeout(() => { html5QrCode.resume(); isScanProcessing = false; }, 1500);
                }
                else {
                    // 🔥 1. സ്ക്രീനിൽ ഉടൻ തന്നെ റിസൾട്ട് കാണിക്കുന്നു (No Delay at all!)
                    showScanFeedback("TRACKING SAVED ✅", currentOrder, decodedText, false, "Moved to Tracked Tab Successfully");

                    // 🔥 2. ബാക്ക്ഗ്രൗണ്ടിൽ സേവ് ചെയ്യുന്നു (കാർഡുകൾ റീലോഡ് ചെയ്യുന്നത് സ്കാനറിനെ ബാധിക്കാതിരിക്കാൻ)
                    setTimeout(() => {
                        updateOrder(tempOid, 'Dispatched', decodedText, true);
                        updateAdminMeta(tempOid, 'tracked', 'T');
                    }, 50);

                    if (scanMode === 'tracking_single') {
                        setTimeout(() => { closeScanner(); isScanProcessing = false; }, 500);
                    } else {
                        scanStep = 1;
                        setTimeout(() => { $('#scan-mode-title').text("SCAN NEXT ORDER QR"); }, 800);

                        // ബാർകോഡ് സേവ് ചെയ്ത ശേഷം അടുത്തത് സ്കാൻ ചെയ്യാൻ 1 സെക്കൻഡ് ഡിലേ
                        html5QrCode.pause();
                        setTimeout(() => { html5QrCode.resume(); isScanProcessing = false; }, 1000);
                    }
                }
            }
        }
    }

    // 🔍 MODE 3: VERIFY (QR Only)
    else if (scanMode === 'verify') {
        if (decodedText.startsWith("ORD-") || decodedText.startsWith("K-")) {
            let order = allOrders.find(o => o.orderid === decodedText);
            if (!order) {
                showScanFeedback("ORDER NOT FOUND ❌", null, decodedText, true);
                html5QrCode.pause();
                setTimeout(() => { html5QrCode.resume(); isScanProcessing = false; }, 1000);
            } else {
                showScanFeedback("VERIFIED ✅", order, decodedText, false, "Loading details...");

                setTimeout(() => {
                    stopScanner();
                    isScanProcessing = false;

                    let searchInput = document.getElementById('searchInput');
                    if (searchInput) {
                        searchInput.value = decodedText;
                        filterOrders();
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                }, 800);
            }
        } else {
            showScanFeedback("INVALID QR CODE ❌", null, decodedText, true);
            html5QrCode.pause();
            setTimeout(() => { html5QrCode.resume(); isScanProcessing = false; }, 800);
        }
    }
}

function parcelBottleCount(order) {
    const count = parseInt(order?.quantity ?? order?.Quantity, 10);
    return Number.isSafeInteger(count) && count > 0 ? count : null;
}
function scanQuantityBadge(order) {
    const count = parcelBottleCount(order);
    return count > 1
        ? `<span class="badge bg-danger text-white" style="font-size:14px;padding:5px 9px;border-radius:6px;">QTY: ${count}</span>`
        : `<span style="font-size:11px;color:#888;font-weight:700;">QTY: ${count ?? '—'}</span>`;
}

// 🔥 UPDATED UI: Highlights Code & Correct Priority (With Manual Edit)
function showScanFeedback(statusHtml, order, code = "", isError = false, extraMsg = "") {
    let color = isError ? "#dc3545" : "#2e7d32";
    let bg = isError ? "#fff5f5" : "#f0fdf4";

    $('#scan-status-text').css('color', color).html(statusHtml);
    $('#scan-result-box').css('background', bg);

    let htmlContent = "";

    // 1. SCANNED CODE (HIGHLIGHTED BIG + EDIT BUTTON)
    if (code) {
        let label = (code.startsWith("ORD-") || code.startsWith("K-")) ? "QR CODE" : "BARCODE";

        // 🔥 ട്രാക്കിങ് ബാർകോഡ് ആണെങ്കിൽ എഡിറ്റ് ബട്ടൺ കാണിക്കാൻ (ക്ലോസ് ആവില്ല)
        let editBtnHtml = "";
        if (label === "BARCODE" && order && order.orderid) {
            editBtnHtml = `
            <button onclick="if(html5QrCode) html5QrCode.pause(); editTracking('${order.orderid}', '${code}', true);" 
                    class="btn btn-sm btn-outline-secondary mt-2 fw-bold" 
                    style="font-size:10px; padding: 4px 15px; border-radius: 6px;">
                <i class="fas fa-edit"></i> Edit Manually
            </button>`;
        }

        htmlContent += `
        <div style="background:#fff; border:2px dashed ${color}; padding:10px; border-radius:8px; margin-bottom:10px; text-align:center;">
            <div style="font-size:10px; font-weight:700; color:#888; letter-spacing:1px;">SCANNED ${label}</div>
            <div style="font-size:18px; font-weight:800; color:#333; font-family:monospace; word-break:break-all; margin-top:2px;">${code}</div>
            ${editBtnHtml}
        </div>`;
    }

    // 2. EXTRA MESSAGE (Error Details or Instructions)
    if (extraMsg) {
        htmlContent += `<div style="text-align:center; font-size:13px; color:${isError ? '#dc3545' : '#555'}; font-weight:600; margin-bottom:10px; padding:5px; background:rgba(255,255,255,0.5); border-radius:5px;">${extraMsg}</div>`;
    }

    // 3. CURRENT ORDER DETAILS (Large) - പേരും ഫോൺ നമ്പറും ചേർത്തു!
    if (order) {
        let safe = (v) => String(v || '').toUpperCase();

        // Icons
        let contactIcons = [];
        if (order.phone) contactIcons.push('<i class="fas fa-phone-alt text-primary"></i> ' + order.phone);
        if (order.whatsapp && order.whatsapp !== order.phone) contactIcons.push('<i class="fab fa-whatsapp text-success"></i> ' + order.whatsapp);

        let contactLine = contactIcons.join(' <span class="mx-2 text-muted">|</span> ');

        htmlContent += `
        <div style="background:white; border-radius:12px; padding:15px; box-shadow:0 4px 15px rgba(0,0,0,0.08); text-align:left; border:1px solid #eee;">
            
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px;">
                <span style="background:#333; color:white; padding:2px 8px; border-radius:6px; font-size:11px; font-weight:800;">
                    ${order.orderid.slice(-5)}
                </span>
                ${scanQuantityBadge(order)}
            </div>

            <div style="font-size:18px; font-weight:900; color:#000; margin-bottom:2px;">
                ${safe(order.name)}
            </div>
            
            <div style="font-size:13px; color:#555; line-height:1.4; margin-bottom:10px;">
                ${safe(order.place)}, ${safe(order.district)}
            </div>

            <div style="font-size:12px; background:#f8f9fa; padding:8px; border-radius:8px; border:1px solid #eee; font-weight:700; color:#444;">
                ${contactLine}
            </div>
        </div>`;
    }

    $('#scan-info-text').html(htmlContent);
    $('#scan-result-box').slideDown();
}

function cancelDispatchAction() {
    $('#scan-result-box').slideUp();
    setTimeout(() => {
        if (typeof html5QrCode !== 'undefined' && html5QrCode) html5QrCode.resume();
        isScanProcessing = false;
    }, 500);
}

// 🔥 TOGGLE SORT FUNCTION
function toggleSort() {
    currentSortDir = (currentSortDir === 'desc') ? 'asc' : 'desc';

    // Update Icon
    const icon = currentSortDir === 'desc' ? 'fa-sort-amount-down' : 'fa-sort-amount-up';
    $('#btn-sort i').attr('class', `fas ${icon}`);

    filterOrders(false); // Re-render
}


// 🔥 SERVER SIDE SEARCH FUNCTION
function searchOnServer(term) {
    let btn = $('#list-search button.btn-dark');
    let originalText = btn.html();
    btn.prop('disabled', true).html('<i class="fas fa-spinner fa-spin"></i> SEARCHING SHEET...');

    const query = /^[+\d\s().-]+$/.test(term.trim()) ? normalizePhoneSearch(term) : term;
    (businessApi ? businessApi.orders({q:query,view:'all'}).then(result=>({...result,orders:result.data})) : fetch(`${scriptURL}?action=searchGlobal&query=${encodeURIComponent(query)}`).then(res => res.json()))
        .then(data => {
            btn.prop('disabled', false).html(originalText);

            if (data.result === 'success' && data.orders.length > 0) {
                const searchList = document.getElementById('list-search');
                searchList.innerHTML = `<div class="alert alert-success small fw-bold text-center">Found ${data.orders.length} result(s) from Server!</div>`;

                data.orders.forEach(d => {
                    let exists = allOrders.findIndex(o => o.orderid === d.orderid);
                    if (exists === -1) {
                        // 🔥 ഡാറ്റ ലോക്കലിലേക്ക് ചേർക്കുമ്പോൾ സെർച്ച് സ്ട്രിംഗ് കൂടി ചേർക്കുന്നു
                        d._searchStr = `${d.name || ''} ${d.orderid || ''} ${d.house || ''} ${d.place || ''} ${d.postoffice || ''} ${d.district || ''} ${d.state || ''} ${d.pincode || ''} ${d.phone || ''} ${d.whatsapp || ''} ${d.paidNum || ''}`.toLowerCase();
                        allOrders.push(d);
                    }

                    let idx = allOrders.findIndex(o => o.orderid === d.orderid);
                    searchList.innerHTML += createCardHTML(d, idx, 'search', d.Status);
                });
            } else {
                Swal.fire({ icon: 'warning', title: 'Not Found', text: 'No orders found in the Sheet.', toast: true, position: 'top' });
            }
        })
        .catch(err => {
            btn.prop('disabled', false).html(originalText);
            alert("Search Failed!");
        });
}

// 🔥 CLEAR SEARCH FUNCTION
window.clearSearch = function () {
    document.getElementById('searchInput').value = ''; // 1. Input ക്ലിയർ ചെയ്യുന്നു
    filterOrders(); // 2. ലിസ്റ്റ് പഴയപടി ആക്കുന്നു
    document.getElementById('searchInput').focus(); // 3. വീണ്ടും ടൈപ്പ് ചെയ്യാൻ റെഡി ആക്കുന്നു
}

// 🔥 SWITCH SUB-TABS 
window.switchSubTab = function (type) {
    // Hide All Sub-Lists First within context
    const hide = (ids) => ids.forEach(id => document.getElementById(id).style.display = 'none');
    const show = (id) => document.getElementById(id).style.display = 'flex';
    const btnActive = (id) => document.getElementById(id).className = 'btn btn-sm rounded-pill flex-grow-1 fw-bold btn-dark transition-all';
    const btnInactive = (id) => document.getElementById(id).className = 'btn btn-sm rounded-pill flex-grow-1 fw-bold text-muted transition-all';

    if (type === 'new' || type === 'sent') {
        hide(['list-sub-new', 'list-sub-sent']);
        show(type === 'new' ? 'list-sub-new' : 'list-sub-sent');
        btnActive(type === 'new' ? 'btn-sub-new' : 'btn-sub-sent');
        btnInactive(type === 'new' ? 'btn-sub-sent' : 'btn-sub-new');
    }
    else if (type === 'paid_new' || type === 'paid_printed') {
        hide(['list-paid-new', 'list-paid-printed']);
        show(type === 'paid_new' ? 'list-paid-new' : 'list-paid-printed');
        btnActive(type === 'paid_new' ? 'btn-sub-paid-new' : 'btn-sub-paid-printed');
        btnInactive(type === 'paid_new' ? 'btn-sub-paid-printed' : 'btn-sub-paid-new');
    }
    else if (type === 'disp_new' || type === 'disp_tracked') {
        hide(['list-disp-new', 'list-disp-tracked']);
        show(type === 'disp_new' ? 'list-disp-new' : 'list-disp-tracked');
        btnActive(type === 'disp_new' ? 'btn-sub-disp-new' : 'btn-sub-disp-tracked');
        btnInactive(type === 'disp_new' ? 'btn-sub-disp-tracked' : 'btn-sub-disp-new');
    }
}

// 🔥 HIGHLIGHT CARD FUNCTION
window.highlightCard = function (el) {
    // Remove highlight from all others
    $('.order-card').removeClass('active-highlight-border');

    let card = $(el).closest('.order-card');
    card.addClass('active-highlight-border');
}


// 🔥 SAVE PAID NUMBER (Fixed Error & Offline Support)
window.savePaidNum = function (oid, val) {
    let order = allOrders.find(o => o.orderid === oid);
    if (!order) return;

    let updates = JSON.parse(localStorage.getItem('pendingUpdates') || "[]");
    // A full phone edit owns Paid Phone too: update that draft instead of
    // queuing two writes which can restore an older number during sync.
    const phoneDraft = updates.find(u => u.oid === oid && u.action === 'phones');
    if (phoneDraft) {
        savePhoneNumbers(oid, { ...phoneDraft.data, paidNum: String(val).trim() });
        return;
    }
    let existingIndex = updates.findIndex(u => u.oid === oid && u.action === 'paidNum');

    // 🔥 യഥാർത്ഥ നമ്പർ കണ്ടുപിടിക്കുന്നു
    let trueOldNum = (existingIndex > -1 && updates[existingIndex].oldNum !== undefined) ? updates[existingIndex].oldNum : (order.paidNum || "");

    // Local Update
    order.paidNum = val;
    localStorage.setItem('allOrdersCache', JSON.stringify(allOrders));

    // 🔥 പഴയതിലേക്ക് തന്നെയാണ് മാറ്റിയതെങ്കിൽ ഡിലീറ്റ് ചെയ്യുന്നു
    if (val === trueOldNum) {
        if (existingIndex > -1) updates.splice(existingIndex, 1);
    } else {
        if (existingIndex > -1) {
            updates[existingIndex].num = val;
        } else {
            updates.push({ oid: oid, action: 'paidNum', num: val, oldNum: trueOldNum });
        }
    }

    localStorage.setItem('pendingUpdates', JSON.stringify(updates));
    updateSyncButtonUI();

    setTimeout(() => { filterOrders(false); }, 100);

    showToast('info', 'Paid number queued. Click Sync to save.');
}

// 🔥 Open WhatsApp for Paid Number
window.openPaidNumWA = function (num) {
    let clean = String(num).replace(/[^0-9]/g, '');
    if (clean.length >= 10) {
        if (clean.length === 10) clean = '91' + clean;
        window.open(`https://wa.me/${clean}`, '_blank');
    } else {
        alert("Invalid Phone Number");
    }
}



// 2. ടാബ് മാറുമ്പോൾ സ്ക്രോൾ മുകളിലേക്ക് തന്നെ പോകാൻ (Optional)
const tabButtons = document.querySelectorAll('button[data-bs-toggle="pill"]');
tabButtons.forEach(btn => {
    btn.addEventListener('shown.bs.tab', function (e) {
        // ടാബ് മാറിയാൽ പൊസിഷൻ 0 ആക്കുന്നു
        localStorage.setItem('lastScrollPosition', 0);
    });
});

// 🔥 UPDATE: checkCrossLinking function (To find ALL linked orders instead of just one)
function checkCrossLinking(currentOrder) {
    // നമ്പർ 10 അക്കമാക്കി മാറ്റാനുള്ള ഫംഗ്ഷൻ (Country code 91 ഒഴിവാക്കാൻ)
    const get10Digit = (n) => {
        let clean = String(n || '').replace(/[^0-9]/g, '');
        return clean.length > 10 ? clean.slice(-10) : clean;
    };

    // 1. ഇപ്പോഴത്തെ ഓർഡറിലെ എല്ലാ നമ്പറുകളും 10 അക്കമാക്കി എടുക്കുന്നു
    let myNums = [
        currentOrder.phone,
        currentOrder.whatsapp,
        currentOrder.altphone,
        currentOrder.paidNum
    ].map(get10Digit).filter(n => n.length >= 10 && !n.startsWith('0000'));

    if (myNums.length === 0) return null;

    let matchedOrders = [];
    let primaryMatch = null;

    // 2. ബാക്കിയുള്ള എല്ലാ ഓർഡറുകളുമായും ഒത്തുനോക്കുന്നു 
    // (ഏറ്റവും പുതിയത് ആദ്യം കിട്ടാൻ reverse ചെയ്യുന്നു)
    for (let i = allOrders.length - 1; i >= 0; i--) {
        let other = allOrders[i];

        // സ്വന്തം ഓർഡർ ആണെങ്കിൽ സ്കിപ്പ് ചെയ്യുക
        if (other.orderid === currentOrder.orderid) continue;

        let theirNums = [
            other.phone,
            other.whatsapp,
            other.altphone,
            other.paidNum
        ].map(get10Digit).filter(n => n.length >= 10);

        // 3. ക്രോസ് ചെക്കിംഗ് (എല്ലാ മാച്ചുകളും Array-യിലേക്ക് മാറ്റുന്നു)
        for (let myN of myNums) {
            if (theirNums.includes(myN)) {
                matchedOrders.push(other);
                if (!primaryMatch) primaryMatch = myN;
                break; // ഈ ഓർഡറിൽ മാച്ച് കിട്ടിയാൽ പിന്നെ അടുത്ത 'other' ഓർഡറിലേക്ക് പോകാൻ
            }
        }
    }

    // 4. മാച്ച് കിട്ടിയ ഓർഡറുകൾ എല്ലാം തിരികെ അയക്കുന്നു
    if (matchedOrders.length > 0) {
        return { orders: matchedOrders, matchedNum: primaryMatch };
    }

    return null;
}


// 🔥 COPY ORDER ID & OPEN WHATSAPP WEB
window.searchOrderInWA = function (oid) {
    // 1. Order ID കോപ്പി ചെയ്യുന്നു
    navigator.clipboard.writeText(oid).then(() => {
        showToast('success', 'Order ID Copied! Paste in WhatsApp Search 📋');

        // 2. WhatsApp Web തുറക്കുന്നു
        window.open('https://web.whatsapp.com/', '_blank');
    }).catch(err => {
        console.error('Copy failed', err);
        showToast('error', 'Copy failed! Please copy manually.');
    });
}


// 🔥 CLIPBOARD COPY FUNCTION
window.copyToClipboard = function (text) {
    navigator.clipboard.writeText(text).then(() => {
        showToast('success', 'Copied: ' + text);
    }).catch(err => console.error('Copy failed', err));
}



// ==========================================
// 🔥 BEAUTIFUL DATE PICKER (Flatpickr)
// ==========================================

// 1. Load Flatpickr Library Dynamically
function loadFlatpickr(callback) {
    if (typeof flatpickr !== 'undefined') { callback(); return; }

    // Load CSS (Blue Theme)
    let link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://npmcdn.com/flatpickr/dist/themes/material_blue.css';
    document.head.appendChild(link);

    // Load JS
    let script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/flatpickr';
    script.onload = callback;
    document.head.appendChild(script);
}


window.loadOldTrackingOrders = function () {
    showAllTracking = true;
    filterOrders(false);
};

window.loadOldSentOrders = function () {
    window.showAllSent = true;
    filterOrders(false);
};
window.loadOldPendingOrders = function () {
    window.showAllPending = true;
    filterOrders(false);
};
window.loadOldDispNewOrders = function () {
    window.showAllDispNew = true;
    filterOrders(false);
};


// 🔥 1. കാറ്റഗറി മാറ്റുമ്പോൾ Field മാറ്റാനുള്ള Helper Function
window.toggleEditPartnerSelect = function () {
    let cat = document.getElementById('edit-exp-cat').value;
    if (cat === 'Salary') {
        document.getElementById('edit-partner-section').style.display = 'block';
        document.getElementById('edit-vendor-section').style.display = 'none';
    } else {
        document.getElementById('edit-partner-section').style.display = 'none';
        document.getElementById('edit-vendor-section').style.display = 'block';
    }
};

// 🔥 2. എഡിറ്റ് വിൻഡോയിലെ കാർഡ് സെലക്ട് ചെയ്യാൻ
window.selectEditPartner = function (name, el) {
    $('#edit-partner-section .partner-card').removeClass('selected').css({ 'border-color': '#e2e8f0', 'background-color': '#fff' });
    $('#edit-partner-section .check-icon').attr('class', 'far fa-circle text-muted check-icon');

    $(el).addClass('selected').css({ 'border-color': '#198754', 'background-color': '#f6fdf9' });
    $(el).find('.check-icon').attr('class', 'fas fa-check-circle text-success check-icon');

    $('#edit-exp-partner-val').val(name);
};

// 🔥 SUBMIT EDITED EXPENSE TO SERVER
function submitEditedExpense(updateData) {
    Swal.fire({
        title: 'Updating...',
        text: 'Saving your changes to the server.',
        allowOutsideClick: false,
        didOpen: () => { Swal.showLoading(); }
    });

    adminServiceFetch(scriptURL, {
        method: 'POST',
        body: JSON.stringify({ action: 'editExpense', data: updateData })
    })
        .then(res => res.json())
        .then(res => {
            if (res.result === 'success') {
                Swal.fire({ icon: 'success', title: 'Updated!', text: 'Expense has been modified.', timer: 2000, showConfirmButton: false });
                // അപ്ഡേറ്റ് ചെയ്ത ശേഷം ഡാഷ്‌ബോർഡ് റീലോഡ് ചെയ്യുന്നു
                setTimeout(() => { location.reload(); }, 2000);
            } else {
                Swal.fire('Error', 'Could not find or update the expense.', 'error');
            }
        }).catch(err => {
            Swal.fire('Error', 'Network Error. Try again.', 'error');
        });
}






// 🔥 NEXT / PREV MONTH LOGIC
window.loadPreviousMonthDayBook = function () {
    let prevDate = new Date(selectedDate);
    prevDate.setMonth(prevDate.getMonth() - 1);
    selectedDate = prevDate;
    changeDashDate();
}

window.loadNextMonthDayBook = function () {
    let nextDate = new Date(selectedDate);
    nextDate.setMonth(nextDate.getMonth() + 1);

    // ഭാവിയിലോട്ട് പോകുന്നത് തടയാൻ
    let today = new Date();
    if (nextDate.getFullYear() > today.getFullYear() || (nextDate.getFullYear() === today.getFullYear() && nextDate.getMonth() > today.getMonth())) {
        return;
    }

    selectedDate = nextDate;
    changeDashDate();
}

// 🔥 1. DETAILED MONTHLY OVERVIEW (Dynamic Product Filter, Excluded UI & Date Scope BUG FIXED)
window.renderDetailedMonthlyOverview = function () {
    if (!dashboardData || !dashboardData.monthTimeline) return;

    if ($('#detailed-overview-container').length === 0) {
        $('<div id="detailed-overview-container" class="mt-3 mb-4"></div>').insertAfter('#tx-details-area');
    }

    if ($('#btn-direct-sale').length === 0) {
        $(`
        <button id="btn-direct-sale" onclick="showOfflineSaleModal()" class="btn w-100 fw-bold mt-2 mb-3 shadow-sm d-flex justify-content-center align-items-center gap-2" style="border-radius:12px; padding:12px; font-size:14px; border:2px solid #000; background-color:#ffc107; color:#000;">
            <i class="fas fa-shopping-cart fs-5"></i> <span>DIRECT / PARTNER SALE</span>
        </button>
        `).insertBefore('#tx-details-area');
    }

    let mY = selectedDate.getFullYear();
    let mM = selectedDate.getMonth();
    let firstDateMs = Date.now();
    let monthName = selectedDate.toLocaleString('en-US', { month: 'long', year: 'numeric' });

    let tSales = 0, tBottles = 0, tBottleCost = 0;
    let tCourierCost = 0, tActualCourier = 0, tOtherExpense = 0, tMaterialExpense = 0;
    let monthOrders = 0, monthPaidCount = 0, monthDispatchedCount = 0;

    let orderBreakdown = {};
    let costBreakdown = {};
    let expenseCategories = { "Food": 0, "Travel": 0, "Ads": 0, "Refund": 0, "Other": [] };

    let lifeIncome = 0, lifeBottleCost = 0, lifeCourier = 0;

    // 🔥 NEW: Excluded ആക്കിയ പ്രൊഡക്റ്റുകളുടെ കണക്ക് വെക്കാൻ
    let excludedStats = {};

    let pendingUpdates = JSON.parse(localStorage.getItem('pendingUpdates') || "[]");

    if (!businessApi) allOrders.forEach(o => {
        let sheetStatus = String(o.Status || o.status || 'Pending').trim().toLowerCase();
        let localStatusUpdate = pendingUpdates.find(u => u.oid === o.orderid && u.action !== 'meta' && u.action !== 'paidNum');
        let activeStatus = localStatusUpdate && localStatusUpdate.status ? String(localStatusUpdate.status).trim().toLowerCase() : sheetStatus;

        if (sheetStatus === 'archive' || sheetStatus === 'refunded') return;
        if (activeStatus === 'archive' || activeStatus === 'refunded') return;
        if (!['paid', 'dispatched', 'delivered', 'completed'].includes(activeStatus)) return;

        let qty = parseInt(o.quantity || o.Quantity) || 1;
        let productType = (o.product || o.Product || defaultProductName()).trim();

        let pDateStr = o.paidDate || o['Paid Date'] || o.Paid_Date || o.timestamp || o.Date || o.date;
        let pDate = parseOrderDate(pDateStr, o.orderid);
        if (isNaN(pDate.getTime())) return;

        if (pDate.getTime() < firstDateMs) {
            firstDateMs = pDate.getTime();
        }

        let isThisMonth = (pDate.getFullYear() === mY && pDate.getMonth() === mM);

        let isDirect = false;
        if (o.adminMeta && o.adminMeta.includes('DDelivery')) {
            let match = o.adminMeta.match(/DDelivery([a-zA-Z]+)_(\d+)/);
            if (match) isDirect = true;
        }

        let amt = parseInt(o.grandTotal || o.Grand_Total) || 0;
        if (isNaN(amt) || amt <= 0) {
            let pInfo = calculatePriceInfo(o, qty, o.state || o.State, o.provider || o.Courier_Provider);
            amt = parseInt(pInfo.total.replace(/[^0-9]/g, '')) || 0;
        }

        if (isDirect) {
            let standardPrice = (typeof courierRates !== 'undefined' && courierRates.prices && courierRates.prices[qty]) ? Number(courierRates.prices[qty]) : (qty * 650);
            amt = standardPrice;
        }

        let dbCost = parseInt(o.Product_Base_Cost || o.productBaseCost);
        let rowCost = (!isNaN(dbCost) && dbCost > 0) ? dbCost : (qty * 330);

        let actualC = 0, totalC = 0;
        let dDate = new Date(NaN);

        if (!isDirect && activeStatus !== 'paid') {
            let dDateStr = o['Dispatched Date'] || o.Dispatched_Date || o.dispatchedDate || pDateStr;

            // 🔥 CRITICAL FIX: ഇവിടുത്തെ 'let' പൂർണ്ണമായും ഒഴിവാക്കി!
            dDate = parseOrderDate(dDateStr, o.orderid);

            actualC = parseFloat(o.actualCourierCost || o.Actual_Courier_Cost) || 0;
            totalC = parseFloat(o.Courier_Charge || o.courierCharge) || 0;

            if (totalC <= 0) totalC = getCourierRate(o.state || o.State, o.provider || o.Courier_Provider, qty);
            if (actualC <= 0) actualC = getBaseCourierRate(o.state || o.State, o.provider || o.Courier_Provider, qty);
        }

        // 🔥 CRITICAL LOGIC: ചെക്ക് ചെയ്ത പ്രൊഡക്റ്റ് ആണെങ്കിൽ മാത്രം മെയിൻ കാൽക്കുലേഷനിലേക്ക് എടുക്കുന്നു
        if (window.activeProducts.has(productType)) {
            lifeIncome += amt;
            lifeBottleCost += rowCost;
            lifeCourier += actualC;

            if (!isDirect && activeStatus !== 'paid' && !isNaN(dDate.getTime()) && dDate.getFullYear() === mY && dDate.getMonth() === mM) {
                tCourierCost += totalC;
                tActualCourier += actualC;
            }

            if (isThisMonth) {
                tSales += amt;
                tBottles += qty;
                tBottleCost += rowCost;
                monthOrders++;

                if (activeStatus === 'paid') monthPaidCount += qty;
                else monthDispatchedCount += qty;

                let key = `₹${amt}`;
                orderBreakdown[key] = (orderBreakdown[key] || 0) + 1;

                if (qty > 0) {
                    let cKey = `₹${Math.round(rowCost / qty)}`;
                    costBreakdown[cKey] = (costBreakdown[cKey] || 0) + qty;
                }
            }
        } else {
            if (isThisMonth) {
                if (!excludedStats[productType]) excludedStats[productType] = { qty: 0, amt: 0 };
                excludedStats[productType].qty += qty;
                excludedStats[productType].amt += amt;
            }
        }
    });

    let lifeOtherExp = dashboardData.lifetimeOtherExpense || 0;
    let combinedExps = [];
    if (dashboardData.monthTimeline && dashboardData.monthTimeline.expense) combinedExps = combinedExps.concat(dashboardData.monthTimeline.expense);
    let offExps = JSON.parse(localStorage.getItem('pendingExpenses') || "[]");

    offExps.forEach(e => {
        let eDate = new Date(e.date);
        let catStr = String(e.category || e.cat || '').toLowerCase();
        let isDeductible = !e.isCourier && !catStr.includes('salary') && !catStr.includes('refund') && !catStr.includes('material');
        if (isDeductible) lifeOtherExp += parseFloat(e.amount || 0);
        if (eDate.getFullYear() === mY && eDate.getMonth() === mM) combinedExps.push(e);
    });

    combinedExps.forEach(e => {
        let eDate = parseOrderDate(e.date);
        if (eDate.getFullYear() !== mY || eDate.getMonth() !== mM) return;

        let amt = Number(e.amount) || 0;
        if (!e.isCourier) {
            let catStr = String(e.cat || e.category || '').toLowerCase();
            if (catStr.includes('material')) tMaterialExpense += amt;
            else if (catStr.includes('refund')) expenseCategories["Refund"] += amt;
            else if (!catStr.includes('salary')) {
                tOtherExpense += amt;
                if (catStr.includes('food')) expenseCategories["Food"] += amt;
                else if (catStr.includes('travel') || catStr.includes('transport')) expenseCategories["Travel"] += amt;
                else if (catStr.includes('ads') || catStr.includes('marketing')) expenseCategories["Ads"] += amt;
                else expenseCategories["Other"].push(`₹${amt} (${e.vendor || e.desc || 'Office Exp'})`);
            }
        }
    });

    if (businessApi) {
        const totals=dashboardData.monthlyReport.totals, life=dashboardData.summary.lifetime, detail=dashboardData.details;
        tSales=totals.income;tBottles=totals.units;tBottleCost=totals.productCost;tActualCourier=totals.courier;tCourierCost=dashboardData.summary.monthly.delivery;
        tOtherExpense=totals.other;tMaterialExpense=totals.material;monthOrders=totals.orders;monthPaidCount=detail.paidUnits;monthDispatchedCount=detail.dispatchedUnits;
        lifeIncome=life.income;lifeBottleCost=life.productCost;lifeCourier=life.courier;lifeOtherExp=life.other;
        orderBreakdown=detail.orderBreakdown;costBreakdown=detail.costBreakdown;
        if(dashboardData.firstSale)firstDateMs=new Date(dashboardData.firstSale+'T00:00:00+05:30').getTime();
    }

    let salamTaken = dashboardData.partners["Salam"] ? (dashboardData.partners["Salam"].withdrawn || 0) : 0;
    let samadTaken = dashboardData.partners["Samad"] ? (dashboardData.partners["Samad"].withdrawn || 0) : 0;
    let jazeelaTaken = dashboardData.partners["Jazeela"] ? (dashboardData.partners["Jazeela"].withdrawn || 0) : 0;
    let totalSalaryTaken = salamTaken + samadTaken + jazeelaTaken;

    let totalExpense = tBottleCost + tActualCourier + tOtherExpense;
    let netProfit = tSales - totalExpense;
    window.currentLiveProfit = netProfit > 0 ? netProfit : 0;

    let salamShare = netProfit > 0 ? Math.floor(netProfit * 0.20) : 0;
    let samadShare = netProfit > 0 ? Math.floor(netProfit * 0.70) : 0;
    let jazeelaShare = netProfit > 0 ? netProfit - (salamShare + samadShare) : 0;

    if (businessApi) {
        const shares=dashboardData.monthlyReport.partnerShares;
        salamShare=shares.Salam||0;samadShare=shares.Samad||0;jazeelaShare=shares.Jazeela||0;
    }
    let avgBottleRate = tBottles > 0 ? Math.round(tBottleCost / tBottles) : (businessApi ? 0 : 330);
    let lifeBankBalance = lifeIncome - (lifeBottleCost + lifeCourier + lifeOtherExp + totalSalaryTaken);

    let firstDateStr = KafakDates.format(new Date(firstDateMs),true);
    let todayStr = KafakDates.format(new Date(),true);

    // 🔥 DYNAMIC COLORING FOR CHERUTHEN (No Hardcoding)
    let breakdownArr = [];
    for (let a in orderBreakdown) {
        if (a.toLowerCase().includes("cheruthen")) {
            breakdownArr.push(`<span style="color: darkred; font-weight: bold;">${a} x ${orderBreakdown[a]}</span>`);
        } else {
            breakdownArr.push(`${a} x ${orderBreakdown[a]}`);
        }
    }

    let costBreakdownArr = [];
    for (let c in costBreakdown) {
        if (c.toLowerCase().includes("cheruthen")) {
            costBreakdownArr.push(`<span style="color: darkred; font-weight: bold;">${c} x ${costBreakdown[c]}</span>`);
        } else {
            costBreakdownArr.push(`${c} x ${costBreakdown[c]}`);
        }
    }

    let todayDate = new Date();
    let isCurrentMonth = (mY === todayDate.getFullYear() && mM === todayDate.getMonth());
    let monthLabel = isCurrentMonth ? `This Month (${monthName})` : `${monthName} Overview`;

    let prevBtn = `<button type="button" class="btn btn-sm btn-outline-secondary rounded-pill px-3 py-1 shadow-sm" style="font-size:11px; color:#cbd5e1; border-color:#475569;" onclick="loadPreviousMonthDayBook()"><i class="fas fa-chevron-left me-1"></i> Prev</button>`;
    let nextBtn = isCurrentMonth ? `<div style="width:75px;"></div>` : `<button type="button" class="btn btn-sm btn-outline-secondary rounded-pill px-3 py-1 shadow-sm" style="font-size:11px; color:#cbd5e1; border-color:#475569;" onclick="loadNextMonthDayBook()">Next <i class="fas fa-chevron-right ms-1"></i></button>`;

    // 🟢 LIFETIME BANK BALANCE UI 
    let lifetimeHtml = `
    <div class="alert p-4 mb-4 shadow-sm" style="border-radius:16px; background: linear-gradient(135deg, #0f172a, #1e293b); border: 2px solid #334155; position: relative; overflow: hidden;">
        <div class="d-flex justify-content-between align-items-center mb-2">
            <div style="font-size:12px; font-weight:800; color:#38bdf8; text-transform:uppercase; letter-spacing:1px;">
                <i class="fas fa-university me-2"></i>LIFETIME BALANCE
            </div>
            <div style="font-size:10px; color:#e2e8f0; cursor:pointer; font-weight:bold; background: rgba(255,255,255,0.1); padding: 6px 10px; border-radius: 6px;" onclick="$('#globalBankBreakdown').slideToggle();">
                View Details <i class="fas fa-chevron-down ms-1"></i>
            </div>
        </div>

        <div class="fw-bolder text-start mt-2" style="font-size:36px; letter-spacing: 1px; color:#ffffff; text-shadow: 0 2px 4px rgba(0,0,0,0.3);">
            ₹${lifeBankBalance.toLocaleString()}
        </div>
        <div class="mt-1 fw-bold text-start" style="font-size:10px; letter-spacing:0.5px; color:#94a3b8;">
            ${firstDateStr.toUpperCase()} - ${todayStr.toUpperCase()}
        </div>
        
        <div id="globalBankBreakdown" style="display:none; margin-top:15px; padding-top:15px; border-top:1px dashed #475569; font-size:13px; text-align:left;">
            <div class="d-flex justify-content-between mb-2">
                <span style="color:#f1f5f9;">Total Income:</span>
                <span style="color:#4ade80; font-weight:bold;">+ ₹${lifeIncome.toLocaleString()}</span>
            </div>
            <div class="d-flex justify-content-between mb-2">
                <span style="color:#f1f5f9;">Bottle / Base Cost:</span>
                <span style="color:#f87171; font-weight:bold;">- ₹${lifeBottleCost.toLocaleString()}</span>
            </div>
            <div class="d-flex justify-content-between mb-2">
                <span style="color:#f1f5f9;">Courier Charges:</span>
                <span style="color:#f87171; font-weight:bold;">- ₹${lifeCourier.toLocaleString()}</span>
            </div>
            <div class="d-flex justify-content-between mb-1">
                <span style="color:#f1f5f9;">Other Expenses:</span>
                <span style="color:#f87171; font-weight:bold;">- ₹${lifeOtherExp.toLocaleString()}</span>
            </div>
            
            <div class="d-flex justify-content-between mb-0 mt-3 pt-2" style="border-top:1px solid rgba(255,255,255,0.1);">
                <span style="color:#facc15;">Partner Salary Taken:</span>
                <span style="color:#facc15; font-weight:bold;">- ₹${totalSalaryTaken.toLocaleString()}</span>
            </div>
            <div class="mb-2 text-end" style="font-size:10px; font-weight:600; color:#94a3b8;">
                (Samad: ₹${samadTaken.toLocaleString()} | Salam: ₹${salamTaken.toLocaleString()} | Jazi: ₹${jazeelaTaken.toLocaleString()})
            </div>

            <div class="text-end pt-2 mt-2" style="border-top:1px solid rgba(255,255,255,0.1);">
                <span style="font-size:16px; font-weight:900; color:#38bdf8;">= ₹${lifeBankBalance.toLocaleString()}</span>
            </div>
        </div>
    </div>`;

    // 🟢 MONTHLY PROFIT BREAKDOWN UI 
    let monthlyHtml = `
    <div class="p-4 rounded-4 shadow mb-2" style="background: linear-gradient(135deg, #1e293b, #0f172a);">
        <h6 class="fw-bold text-uppercase mb-4 text-center" style="letter-spacing:1px; color:#cbd5e1;">
            <i class="fas fa-chart-pie me-2"></i> Monthly Profit Breakdown
        </h6>
        
        <div class="d-flex justify-content-between align-items-center mb-3 pb-2" style="border-bottom:1px solid rgba(255,255,255,0.1);">
            ${prevBtn}
            <span style="font-size:14px; font-weight:bold; letter-spacing: 1px; color:#ffffff;">${monthLabel}</span>
            ${nextBtn}
        </div>

        <div class="d-flex justify-content-between mb-1">
            <span style="color:#94a3b8; font-weight:bold;">Sales: <span style="color:#ffffff;">${monthOrders}</span></span>
            <span style="color:#94a3b8; font-weight:bold;">Bottles: <span style="color:#ffffff;">${tBottles}</span></span>
        </div>
        
        <div class="d-flex justify-content-between mb-2 pb-2" style="font-size: 11px; border-bottom:1px solid rgba(255,255,255,0.05);">
            <span style="color:#4ade80; font-weight:bold;"><i class="fas fa-check-circle"></i> Paid: ${monthPaidCount}</span>
            <span style="color:#38bdf8; font-weight:bold;"><i class="fas fa-shipping-fast"></i> Dispatched: ${monthDispatchedCount}</span>
        </div>
        
        <div class="small mb-1 fst-italic mt-2" style="font-size:10px; line-height: 1.4; color:#cbd5e1;">
            <span style="font-weight:bold; color:#94a3b8;">Sales:</span> ${breakdownArr.join(', ')}
        </div>
        <div class="small mb-2 fst-italic" style="font-size:10px; line-height: 1.4; color:#cbd5e1;">
            <span style="font-weight:bold; color:#94a3b8;">Base Cost:</span> ${costBreakdownArr.join(', ')}
        </div>

        <div class="d-flex justify-content-between align-items-center mt-3 mb-3 pb-2" style="border-bottom:1px solid rgba(255,255,255,0.1);">
            <span style="font-size:13px; font-weight:bold; color:#f1f5f9;"><i class="fas fa-coins text-warning me-2"></i>Total Revenue</span>
            <span style="font-size:18px; font-weight:bold; color:#4ade80;">₹${tSales.toLocaleString()}</span>
        </div>

        <div class="mb-2 ps-3 border-start border-3" style="border-color: #f87171 !important;">
            <div style="font-size:11px; font-weight:bold; letter-spacing:0.5px; color:#f87171; margin-bottom:8px;">MINUS EXPENSES (INCLUDED):</div>
            
            <div class="d-flex justify-content-between align-items-start mt-2">
                <div>
                    <div style="font-size:12px; color:#f1f5f9;">🍾 Bottle Making Cost</div>
                    <div style="font-size:11px; font-weight:600; color:#facc15;">(${tBottles} bottles × ₹${avgBottleRate})</div>
                </div>
                <span style="font-size:13px; font-weight:bold; color:#f87171;">- ₹${tBottleCost.toLocaleString()}</span>
            </div>
            
            <div class="d-flex justify-content-between align-items-start mt-2">
                <div>
                    <div style="font-size:12px; color:#f1f5f9;">🚚 Courier & Transport</div>
                    <div style="font-size:10px; font-weight:600; color:#facc15;">(Total: ₹${tCourierCost.toLocaleString()} | Margin: ₹${(tCourierCost - tActualCourier).toLocaleString()})</div>
                </div>
                <span style="font-size:13px; font-weight:bold; color:#f87171;">- ₹${tActualCourier.toLocaleString()}</span>
            </div>
            
            <div class="d-flex justify-content-between align-items-start mt-2 pb-2" style="border-bottom:1px solid rgba(255,255,255,0.1);">
                <div>
                    <div style="font-size:12px; color:#f1f5f9;">🧾 Other Expenses</div>
                    <div style="font-size:10px; font-weight:600; color:#f87171; opacity:0.8;">(Food, Travel, Ads, Misc)</div>
                </div>
                <span style="font-size:13px; font-weight:bold; color:#f87171;">- ₹${tOtherExpense.toLocaleString()}</span>
            </div>
        </div>
        
        ${expenseCategories["Food"] > 0 ? `<div class="d-flex justify-content-between mb-1" style="font-size:10px;"><span style="color:#94a3b8; padding-left:8px;">🍔 Food:</span><span style="color:#f87171; font-weight:bold;">- ₹${expenseCategories["Food"].toLocaleString()}</span></div>` : ''}
        ${expenseCategories["Travel"] > 0 ? `<div class="d-flex justify-content-between mb-1" style="font-size:10px;"><span style="color:#94a3b8; padding-left:8px;">⛽ Travel:</span><span style="color:#f87171; font-weight:bold;">- ₹${expenseCategories["Travel"].toLocaleString()}</span></div>` : ''}
        ${expenseCategories["Ads"] > 0 ? `<div class="d-flex justify-content-between mb-1" style="font-size:10px;"><span style="color:#94a3b8; padding-left:8px;">📢 Ads:</span><span style="color:#f87171; font-weight:bold;">- ₹${expenseCategories["Ads"].toLocaleString()}</span></div>` : ''}
        
        ${expenseCategories["Other"].length > 0 ? `
            <div class="d-flex justify-content-between align-items-start mb-1" style="font-size:10px;">
                <span style="color:#94a3b8; padding-left:8px;">📝 Other:</span>
                <span style="color:#f87171; font-weight:bold; text-align:right;">${expenseCategories["Other"].join('<br>')}</span>
            </div>` : ''}
            
        ${expenseCategories["Refund"] > 0 ? `<div class="d-flex justify-content-between mb-1 mt-2" style="font-size:10px;"><span style="color:#94a3b8; padding-left:8px;">💸 Refund:</span><div><span style="font-weight:bold; color:#cbd5e1;">₹${expenseCategories["Refund"].toLocaleString()}</span> <span class="badge bg-info bg-opacity-10 text-info ms-1" style="font-size:7px;">EXCLUDED</span></div></div>` : ''}
        
        <div class="mt-3 p-2 rounded" style="background: rgba(56, 189, 248, 0.1); border-left: 3px solid #38bdf8;">
            <div class="d-flex justify-content-between align-items-center">
                <div>
                    <div style="font-size:12px; font-weight:bold; color:#38bdf8;"><i class="fas fa-ban me-1"></i> 📦 Material Purchases</div>
                    <div style="font-size:10px; font-weight:600; color:#38bdf8; opacity:0.8;">(EXCLUDED from deduction)</div>
                </div>
                <span style="font-size:13px; font-weight:bold; color:#38bdf8;">₹${tMaterialExpense.toLocaleString()}</span>
            </div>
        </div>

        <div class="d-flex justify-content-between align-items-center mt-4 pt-3" style="border-top:1px solid rgba(255,255,255,0.1);">
            <span style="font-size:14px; font-weight:bold; letter-spacing:1px; text-transform:uppercase; color:#f1f5f9;">Actual Net Profit</span>
            <span style="font-size:24px; font-weight:bolder; color:${netProfit >= 0 ? '#4ade80' : '#f87171'};">
                ₹${netProfit.toLocaleString()}
            </span>
        </div>

        ${netProfit > 0 ? `
        <div class="mt-4 pt-3" style="border-top:1px solid rgba(255,255,255,0.05);">
            <h6 class="text-center fw-bold mb-3" style="font-size:11px; letter-spacing:1px; color:#94a3b8;">PROFIT SHARE SPLIT</h6>
            <div class="d-flex justify-content-between text-center">
                <div class="w-100 px-1 border-end" style="border-color:rgba(255,255,255,0.05) !important;">
                    <div style="font-size:12px; font-weight:bold; color:#38bdf8; margin-bottom:4px;">Salam <span style="font-size:9px; color:#facc15;">(20%)</span></div>
                    <div style="font-size:13px; font-weight:bold; color:#ffffff;">₹${salamShare.toLocaleString()}</div>
                </div>
                <div class="w-100 px-1 border-end" style="border-color:rgba(255,255,255,0.05) !important;">
                    <div style="font-size:12px; font-weight:bold; color:#38bdf8; margin-bottom:4px;">Samad <span style="font-size:9px; color:#facc15;">(70%)</span></div>
                    <div style="font-size:13px; font-weight:bold; color:#ffffff;">₹${samadShare.toLocaleString()}</div>
                </div>
                <div class="w-100 px-1">
                    <div style="font-size:12px; font-weight:bold; color:#38bdf8; margin-bottom:4px;">Jazeela <span style="font-size:9px; color:#facc15;">(10%)</span></div>
                    <div style="font-size:13px; font-weight:bold; color:#ffffff;">₹${jazeelaShare.toLocaleString()}</div>
                </div>
            </div>
        </div>
        ` : `<div class="text-center mt-3" style="font-size:11px; color:#f87171;">No profits to share this month.</div>`}`;

    let excludedHtml = '';
    if (Object.keys(excludedStats).length > 0) {
        let exItems = [];
        for (let p in excludedStats) {
            exItems.push(`${p} x ${excludedStats[p].qty} = ₹${excludedStats[p].amt.toLocaleString()}`);
        }

        excludedHtml = `
        <div class="mt-3 p-3 rounded" style="background: rgba(239, 68, 68, 0.1); border: 1px dashed #ef4444;">
            <div class="d-flex align-items-center mb-1">
                <i class="fas fa-eye-slash text-danger me-2"></i>
                <span style="font-size:11px; font-weight:bold; color:#ef4444; text-transform:uppercase;">Excluded from Calculation:</span>
            </div>
            <div style="font-size:12px; font-weight:800; color:#b91c1c; padding-left:22px;">
                ${exItems.join('<br>')}
            </div>
        </div>`;
    }

    monthlyHtml += excludedHtml + `</div>`;

    $('#detailed-overview-container').html(lifetimeHtml + monthlyHtml);
}

// 🔥 2. RENDER YEARLY OVERVIEW (100% Sync with Dashboard)
window.renderYearlyOverview = function () {
    let currentYear = selectedDate.getFullYear();
    let ySales = 0, yBottles = 0, yBottleCost = 0, yCourierCost = 0, yActualCourier = 0, yOtherExpense = 0;

    if (!businessApi) allOrders.forEach(o => {
        let status = String(o.Status || o.status || 'Pending').trim().toLowerCase();
        let isValidStatus = ['paid', 'dispatched', 'delivered', 'completed'].includes(status);
        if (!isValidStatus) return;

        let qty = parseInt(o.quantity || o.Quantity) || 0;

        let pDateStr = o.paidDate || o['Paid Date'] || o.Paid_Date || o.timestamp || o.Date || o.date;
        let pDate = parseOrderDate(pDateStr);

        if (!isNaN(pDate.getTime()) && pDate.getFullYear() === currentYear) {
            let amt = parseInt(o.grandTotal || o.Grand_Total) || 0;
            if (isNaN(amt) || amt <= 0) {
                let pInfo = calculatePriceInfo(o, qty, o.state || o.State, o.provider || o.Courier_Provider);
                amt = parseInt(pInfo.total.replace(/[^0-9]/g, '')) || 0;
            }
            ySales += amt;
            yBottles += qty;

            let dbCost = parseInt(o.Product_Base_Cost || o.productBaseCost);
            yBottleCost += (!isNaN(dbCost) && dbCost > 0) ? dbCost : (qty * 330);
        }

        if (status !== 'paid') {
            let dDateStr = o['Dispatched Date'] || o.Dispatched_Date || o.dispatchedDate || o.timestamp || o.Date || o.date;
            let dDate = parseOrderDate(dDateStr);
            if (!isNaN(dDate.getTime()) && dDate.getFullYear() === currentYear) {
                let actualC = parseFloat(o.actualCourierCost || o.Actual_Courier_Cost) || 0;
                let totalC = parseFloat(o.Courier_Charge || o.courierCharge) || 0;

                if (totalC <= 0) totalC = getCourierRate(o.state || o.State, o.provider || o.Courier_Provider, qty);
                if (actualC <= 0) actualC = getBaseCourierRate(o.state || o.State, o.provider || o.Courier_Provider, qty);

                yCourierCost += totalC;
                yActualCourier += actualC;
            }
        }
    });

    if (dashboardData && dashboardData.yearTimeline && dashboardData.yearTimeline.expense) {
        dashboardData.yearTimeline.expense.forEach(e => {
            // 🔥 FIX: ആ വർഷത്തെ ചിലവുകൾ മാത്രം എടുക്കുന്നു
            let eDate = parseOrderDate(e.date);
            if (eDate.getFullYear() !== currentYear) return;

            let catName = String(e.cat || '').toLowerCase();
            // Salary ഉം Refund ഉം അല്ലാത്ത എല്ലാ ചിലവുകളും കൂട്ടുന്നു
            if (!e.isCourier && catName !== 'salary' && catName !== 'refund') {
                yOtherExpense += (Number(e.amount) || 0);
            }
        });
    }

    // 🔥 യഥാർത്ഥ കൊറിയർ ചിലവാണ് കുറയ്ക്കേണ്ടത് (yActualCourier)
    if (businessApi) {
        const year=dashboardData.summary.yearly;
        ySales=year.income;yBottles=year.units;yBottleCost=year.productCost;yCourierCost=year.delivery;yActualCourier=year.courier;yOtherExpense=year.other;
    }
    let yTotalExpense = yBottleCost + yActualCourier + yOtherExpense;
    let yNetProfit = ySales - yTotalExpense;

    let profitMargin = ySales > 0 ? ((yNetProfit / ySales) * 100).toFixed(1) : 0;

    let html = `
    <div class="bg-white p-3 rounded-4 shadow-sm border border-primary border-opacity-25 mb-5">
        <h6 class="fw-bold text-dark mb-3 text-center" style="font-size:12px; letter-spacing:0.5px;">
            <i class="fas fa-calendar-check text-primary me-2"></i> YEARLY SNAPSHOT (${currentYear})
        </h6>
        <div class="d-flex justify-content-between text-center align-items-center">
            
            <div class="w-100 border-end border-secondary border-opacity-25 px-1">
                <div class="text-muted mb-1" style="font-size:9px; font-weight:800; letter-spacing:0.5px;">TOTAL SALES</div>
                <div class="fw-bold text-success" style="font-size:14px;">₹${ySales.toLocaleString()}</div>
                <div class="text-secondary mt-1" style="font-size:9px; font-weight:700;">
                    <i class="fas fa-wine-bottle" style="color:#d97706;"></i> ${yBottles} Bottles
                </div>
            </div>
            
            <div class="w-100 border-end border-secondary border-opacity-25 px-1">
                <div class="text-muted mb-1" style="font-size:9px; font-weight:800; letter-spacing:0.5px;">TOTAL EXPENSE</div>
                <div class="fw-bold text-danger" style="font-size:14px;">₹${yTotalExpense.toLocaleString()}</div>
                <div class="text-secondary mt-1" style="font-size:9px; font-weight:700;">
                    <i class="fas fa-truck opacity-75" style="color:#dc3545;"></i> ₹${yActualCourier.toLocaleString()} Courier
                </div>
            </div>
            
            <div class="w-100 px-1">
                <div class="text-muted mb-1" style="font-size:9px; font-weight:800; letter-spacing:0.5px;">NET PROFIT</div>
                <div class="fw-bold ${yNetProfit >= 0 ? 'text-primary' : 'text-danger'}" style="font-size:15px;">₹${yNetProfit.toLocaleString()}</div>
                <div class="text-secondary mt-1" style="font-size:9px; font-weight:700;" title="Profit Margin Percentage">
                    <i class="fas fa-chart-line opacity-75" style="color:${yNetProfit >= 0 ? '#198754' : '#dc3545'};"></i> Margin: ${profitMargin}%
                </div>
            </div>

        </div>
    </div>`;

    if ($('#yearly-overview-container').length === 0) {
        $('<div id="yearly-overview-container"></div>').insertAfter('#detailed-overview-container');
    }
    $('#yearly-overview-container').html(html);
}

// 🔥 സെറ്റിങ്സ് തുറക്കാനും, ലെഫ്റ്റ് ഡ്രോയർ അടയ്ക്കാനും ഉള്ള ഫംഗ്ഷൻ
window.openSettingsModal = function () {
    let drawer = $('#left-drawer');
    let overlay = $('#left-drawer-overlay');

    // മെനു തുറന്നിരിപ്പുണ്ടെങ്കിൽ അത് അടയ്ക്കുന്നു
    if (drawer.hasClass('open') || drawer.css('left') === '0px') {
        drawer.removeClass('open').css('left', '-100%');
        overlay.fadeOut(200);
    }

    // Bootstrap Modal നേരിട്ട് തുറക്കുന്നു (എറർ ഇല്ലാതെ)
    const myModal = new bootstrap.Modal(document.getElementById('settingsModal'));
    myModal.show();

    // കൊറിയർ ഡാറ്റ ലോഡ് ചെയ്യുന്നു
    loadCourierSettings();
};

// 🔥 LOAD SETTINGS FROM SERVER (Network Error Fixed using Fetch)
window.loadCourierSettings = function () {
    $('#courier-settings-container').html('<div class="text-center text-muted p-3"><i class="fas fa-spinner fa-spin me-2"></i> Loading settings...</div>');

    (businessCourierSettings ? businessCourierSettings.load() : fetch(`${scriptURL}?action=getSettings`).then(res => res.json()))
        .then(response => {
            if (response.status === 'success' && response.data) {
                renderSettingsUI(response.data);
            } else {
                $('#courier-settings-container').html('<div class="text-danger p-2 small text-center">Failed to load settings.</div>');
            }
        })
        .catch(error => {
            console.error("Fetch error:", error);
            $('#courier-settings-container').html('<div class="text-danger p-2 small text-center">Network error. Please check Apps Script.</div>');
        });
}

// 🔥 RENDER SETTINGS UI (With Smart Radio Buttons & Text Margin inputs)
function renderSettingsUI(settingsData) {
    let html = '';

    // Base Cost
    if (settingsData.length > 0 && settingsData[0]['Base Cost Per Bottle']) {
        $('#setting-base-cost').val(settingsData[0]['Base Cost Per Bottle']);
    }

    let statesMap = {};
    settingsData.forEach((row, index) => {
        let state = row.Parameter ? row.Parameter.trim().toUpperCase() : "";
        if (state) {
            if (!statesMap[state]) statesMap[state] = [];
            row.actualRow = index + 2;
            statesMap[state].push(row);
        }
    });

    for (let state in statesMap) {
        html += `
        <div class="mb-3 p-2 bg-light border border-secondary border-opacity-25 rounded shadow-sm">
            <h6 class="fw-bold text-dark mb-2 pb-1 border-bottom border-secondary border-opacity-25" style="font-size: 13px;">
                <i class="fas fa-map-marker-alt text-danger me-1"></i> ${state}
            </h6>`;

        let providersList = statesMap[state];
        let showRadio = providersList.length > 1;

        providersList.forEach(row => {
            let provider = row.Provider || "Standard";
            let defVal = String(row['Default'] || row['Col_6'] || row[''] || '').toLowerCase().trim();
            let isDefault = (defVal === 'default' || defVal === 'yes' || defVal === 'true');

            let radioId = `radio-${row.actualRow}`;
            let radioName = `def-${state.replace(/\s+/g, '')}`;

            let providerUIPart = '';

            if (showRadio) {
                providerUIPart = `
                    <div class="form-check m-0">
                        <input class="form-check-input border-primary" type="radio" name="${radioName}" id="${radioId}" ${isDefault ? 'checked' : ''} onchange="setDefaultCourier('${state}', ${row.actualRow})">
                        <label class="form-check-label fw-bold ${isDefault ? 'text-primary' : 'text-dark'}" for="${radioId}" style="font-size: 12px; cursor:pointer;">
                            ${provider} ${isDefault ? '<span class="badge bg-primary ms-1" style="font-size:8px;">DEFAULT</span>' : ''}
                        </label>
                    </div>`;
            } else {
                providerUIPart = `
                    <div class="m-0 fw-bold text-primary" style="font-size: 12px;">
                        <i class="fas fa-truck text-secondary me-1"></i> ${provider} 
                        <span class="badge bg-secondary bg-opacity-25 text-secondary ms-1" style="font-size:8px;">DEFAULT</span>
                    </div>`;
            }

            html += `
            <div class="mb-2 p-2 border ${(isDefault || !showRadio) ? 'border-primary shadow-sm' : 'border-secondary border-opacity-25'} rounded bg-white">
                <div class="d-flex justify-content-between align-items-center mb-1">
                    ${providerUIPart}
                    <span class="badge bg-secondary bg-opacity-10 text-secondary border border-secondary border-opacity-25" style="font-size: 8px;">Row: ${row.actualRow}</span>
                </div>
                
                <div class="input-group input-group-sm mb-1 mt-2">
                    <span class="input-group-text bg-light text-muted" style="font-size: 10px; padding: 0 5px;">Rates</span>
                    <input type="text" id="courier-rate-${row.actualRow}" class="form-control fw-bold text-dark" style="font-size: 11px;" value="${row['Base Rate String'] || ''}">
                </div>
                <div class="input-group input-group-sm">
                    <span class="input-group-text bg-light text-muted" style="font-size: 10px; padding: 0 5px;">Margin ₹</span>
                    <input type="text" id="courier-margin-${row.actualRow}" class="form-control fw-bold text-danger" style="font-size: 11px;" value="${row['Service Charge'] || 0}">
                    <button class="btn btn-outline-danger py-0 px-3 fw-bold" style="font-size: 10px;" onclick="updateCourierRate(${row.actualRow}, '${state}')">SAVE</button>
                </div>
            </div>`;
        });
        html += `</div>`;
    }

    if (html === '') html = '<div class="text-muted p-2 small text-center">No courier regions found.</div>';

    html += `
    <div class="mt-4 pt-3 border-top border-secondary border-opacity-25">
        <h6 class="fw-bold text-dark mb-2" style="font-size: 12px;">
            <i class="fas fa-plus-circle text-success me-1"></i> Add New Courier Region
        </h6>
        <div class="p-2 bg-white border border-success border-opacity-50 rounded-3 shadow-sm">
            <div class="row g-2 mb-2">
                <div class="col-6">
                    <input type="text" id="new-state" class="form-control form-control-sm border-secondary border-opacity-25 fw-bold" style="font-size:11px;" placeholder="State (e.g. GOA)">
                </div>
                <div class="col-6">
                    <input type="text" id="new-provider" class="form-control form-control-sm border-secondary border-opacity-25 fw-bold" style="font-size:11px;" placeholder="Provider (e.g. DTDC)">
                </div>
            </div>
            <div class="row g-2 mb-2">
                <div class="col-6">
                    <input type="text" id="new-rates" class="form-control form-control-sm border-secondary border-opacity-25" style="font-size:11px;" placeholder="Rates (e.g. 1:80, 2:160)">
                </div>
                <div class="col-6">
                    <input type="text" id="new-margin" class="form-control form-control-sm border-secondary border-opacity-25" style="font-size:11px;" placeholder="Margin (e.g. 20 or 1:20, 2:30)">
                </div>
            </div>
            <button class="btn btn-sm btn-success w-100 fw-bold" style="font-size:11px; letter-spacing:0.5px;" onclick="addNewCourierRow()">+ SAVE NEW REGION</button>
        </div>
    </div>
    `;

    $('#courier-settings-container').html(html);
}
// 🔥 SET DEFAULT COURIER 
window.setDefaultCourier = function (state, rowNum) {
    showToast('info', 'Setting default...');

    if (businessCourierSettings) {
        return businessCourierSettings.default(rowNum)
            .then(() => { showToast('success', 'Default courier updated!'); return loadCourierSettings(); })
            .catch(error => showToast('error', error.message));
    }

    adminServiceFetch(scriptURL, {
        method: 'POST',
        body: JSON.stringify({ action: 'setDefaultCourier', state: state, row: rowNum })
    })
        .then(res => res.json())
        .then(res => {
            if (res.status === 'success') {
                showToast('success', 'Default courier updated!');
                loadCourierSettings();
            } else {
                showToast('error', 'Failed to update default');
            }
        })
        .catch(err => {
            showToast('error', 'Network issue');
        });
}

// 🔥 UPDATE BASE COST
window.updateBaseCost = function () {
    if (businessCourierSettings) return showToast('info', 'Update the selected product cost in Kafak Business Product_Costs.');
    let newCost = $('#setting-base-cost').val();
    if (!newCost || isNaN(newCost) || newCost <= 0) return showToast('error', 'Enter valid amount.');
    if (!confirm(`Change Base Bottle Cost to ₹${newCost}? (Affects NEW orders only)`)) return;
    saveSettingToServer('Base Cost', 2, 'K', newCost);
}

// 🔥 UPDATE COURIER RATE
window.updateCourierRate = function (rowNumber, stateName) {
    let newRates = $(`#courier-rate-${rowNumber}`).val();
    let newMargin = $(`#courier-margin-${rowNumber}`).val();
    if (!confirm(`Update rates for ${stateName}?\n\nRates: ${newRates}\nMargin: ₹${newMargin}`)) return;

    if (businessCourierSettings) {
        return businessCourierSettings.rates(rowNumber, newRates, newMargin)
            .then(() => { showToast('success', 'Courier rates updated!'); return loadCourierSettings(); })
            .catch(error => showToast('error', error.message));
    }

    saveSettingToServer(`Rates for ${stateName}`, rowNumber, 'D', newRates);
    setTimeout(() => { saveSettingToServer(`Margin for ${stateName}`, rowNumber, 'F', newMargin); }, 1500);
}

// 🔥 ADD NEW COURIER
window.addNewCourierRow = function () {
    let state = $('#new-state').val().trim().toUpperCase();
    let provider = $('#new-provider').val().trim();
    let rates = $('#new-rates').val().trim();
    let margin = $('#new-margin').val().trim();

    if (!state || !provider || !rates) return showToast('error', 'Missing Information!');
    if (!confirm(`Add new courier rate for ${state} (${provider})?`)) return;

    if (businessCourierSettings) {
        const matching = businessCourierSettings.rows.filter(row => row.Parameter === state);
        const groups = [...new Set((matching.length ? matching : businessCourierSettings.rows).map(row => row['Rate Group']))];
        if (groups.length !== 1) return showToast('error', 'Select the product rate group in the database editor for this region.');
        return businessCourierSettings.add(state, provider, rates, margin || 0, groups[0])
            .then(() => { showToast('success', 'New courier added!'); return loadCourierSettings(); })
            .catch(error => showToast('error', error.message));
    }

    showToast('info', 'Adding new region...');
    adminServiceFetch(scriptURL, {
        method: 'POST',
        body: JSON.stringify({ action: 'addCourierRow', state: state, provider: provider, rates: rates, margin: margin || 0 })
    })
        .then(res => res.json())
        .then(res => {
            if (res.status === 'success') {
                showToast('success', 'New courier added!');
                loadCourierSettings();
            }
        });
}

// 🔥 SAVE AJAX HELPER
function saveSettingToServer(settingName, row, col, val) {
    showToast('info', 'Updating...');
    adminServiceFetch(scriptURL, {
        method: 'POST',
        body: JSON.stringify({ action: 'updateSettingCell', row: row, col: col, value: val })
    })
        .then(res => res.json())
        .then(res => {
            if (res.status === 'success') showToast('success', `${settingName} updated!`);
        });
}

// 🔥 SMART CATEGORY FIX & PARTNER UI RESTORE (Old Beautiful UI)
$(document).ready(function () {
    $(document).on('change', '#exp-category', function () {
        let cat = $(this).val();
        let vendorEl = $('#exp-vendor');

        // നമ്മൾ ഡ്രോപ്പ്ഡൗൺ ആക്കിയതൊക്കെ മാറ്റി വീണ്ടും ഇൻപുട്ട് ബോക്സ് ആക്കുന്നു
        if (vendorEl.is('select')) {
            let inputHtml = `<input type="text" id="exp-vendor" class="form-control mb-2" placeholder="Vendor / Shop Name" style="border: 2px solid #ced4da !important; border-radius: 8px; padding: 10px; background-color: #f8f9fa;">`;
            vendorEl.replaceWith(inputHtml);
            vendorEl = $('#exp-vendor');
        }

        if (cat === 'Salary') {
            // Salary ആണെങ്കിൽ മലയാളത്തിലുള്ള ആ പഴയ UI (Partner Cards) താഴേക്ക് വരുന്നു
            $('#partner-section').slideDown();
            vendorEl.prop('readonly', true).val('').attr('placeholder', 'Select Partner above 👆');

            // കാർഡുകൾ റെൻഡർ ചെയ്യാൻ ഫംഗ്ഷൻ വിളിക്കുന്നു
            if (typeof renderPartnerList === 'function') {
                renderPartnerList();
            }
        } else {
            // മറ്റ് ചിലവുകൾ ആണെങ്കിൽ അത് ഹൈഡ് ചെയ്യുന്നു
            $('#partner-section').slideUp();
            vendorEl.prop('readonly', false).val('').attr('placeholder', 'Vendor Name / Person');
            $('.partner-card').removeClass('selected');
            $('.partner-card .check-icon').attr('class', 'far fa-circle text-muted check-icon');
            $('#exp-amount').val(''); // 🔥 NEW: Amount Blank ആക്കുന്നു!
        }
    });

    // പുതിയ Expense ആഡ് ചെയ്യാൻ പ്ലസ് (+) ബട്ടൺ അല്ലെങ്കിൽ Expense ടാബ് അമർത്തുമ്പോൾ
    $('[data-bs-target="#expenseModal"], #tab-expense, [data-bs-target="#pills-expense"]').on('click', function () {
        setTimeout(() => {
            $('#expense-form input[name=refundOrderId]').val('');
            $('#exp-category').val('Materials').trigger('change');
            $('#partner-section').hide();
            $('#exp-vendor').prop('readonly', false).val('').attr('placeholder', 'Vendor Name / Person');
            $('#exp-amount').val(''); // 🔥 NEW: Amount Blank ആക്കുന്നു!

            let expInput = document.getElementById('exp-date');
            if (expInput && expInput._flatpickr) {
                expInput._flatpickr.setDate(new Date(), false);
            }
        }, 100);
    });
});


// 🔥 SYNC DATA TO GOOGLE SHEET 🔥
// 🔥 INJECT LEFT DRAWER (With Native Smart Print Section - FIXED variables)
function injectLeftDrawer() {
    if ($('#left-drawer').length) return;

    let db = window.globalInventoryDB || {};

    let calculatedMRP = typeof getDefaultMRP === 'function' ? getDefaultMRP() : '750';

    let today = new Date();
    let dd = String(today.getDate()).padStart(2, '0');
    let mm = String(today.getMonth() + 1).padStart(2, '0');
    let yy = String(today.getFullYear()).slice(-2);
    let defaultDate = `${dd} / ${mm} / ${yy}`;

    // 🔥 DYNAMIC BATCH NUMBER (Year anusrittu thaniye maarum)
    let defaultBatch = 'HN' + yy + 'PTT01';

    let savedMrp = (db.honey && db.honey.mrp) ? db.honey.mrp : (localStorage.getItem('label_mrp') || calculatedMRP);

    // Server-il ninnu kittiyillengil dynamic default batch edukkum
    let savedBatch = (db.honey && db.honey.batch) ? db.honey.batch : (localStorage.getItem('label_batch') || defaultBatch);

    // 🔥 FIX: എപ്പോഴും 5 തന്നെ ഡീഫോൾട്ട് ആയി വരാൻ
    let savedStickersPerA4 = '5';
    localStorage.setItem('stickersPerA4', '5');

    let drawerHtml = `
    <div id="left-drawer-overlay" style="display:none; position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.5); z-index:2050;" onclick="toggleLeftDrawer()"></div>
    
    <div id="left-drawer" style="position:fixed; top:0; left:-100%; width:100%; max-width:450px; height:100%; background:#f8fafc; z-index:2060; transition:left 0.3s cubic-bezier(0.4, 0, 0.2, 1); box-shadow: 2px 0 30px rgba(0,0,0,0.1); overflow:hidden; display:flex; flex-direction:column;">
        
        <div class="p-3 text-white d-flex justify-content-between align-items-center" style="background: linear-gradient(135deg, #1e293b, #0f172a);">
            <h6 class="m-0 fw-bold" style="letter-spacing:1px; font-size:14px;"><i class="fas fa-tools me-2 text-warning"></i> ADMIN TOOLS</h6>
            <i class="fas fa-times fs-5" style="cursor:pointer; opacity:0.8;" onclick="toggleLeftDrawer()"></i>
        </div>
        
        <ul class="nav nav-pills p-2 shadow-sm mx-2 mt-2" id="drawer-tabs" role="tablist" style="background:#e2e8f0; gap:5px;">
            <li class="nav-item flex-grow-1 text-center" role="presentation">
                <button class="nav-link active w-100 fw-bold rounded p-2 text-dark" style="font-size:12px;" data-bs-toggle="pill" data-bs-target="#drawer-design" type="button" role="tab"><i class="fas fa-print text-primary me-1"></i> Label</button>
            </li>
            <li class="nav-item flex-grow-1 text-center" role="presentation">
                <button class="nav-link w-100 fw-bold rounded p-2 text-dark" style="font-size:12px;" data-bs-toggle="pill" data-bs-target="#drawer-docs" type="button" role="tab"><i class="fas fa-folder-open text-warning me-1"></i> Docs</button>
            </li>
            <li class="nav-item flex-grow-1 text-center" role="presentation" id="tab-btn-settings">
                <button class="nav-link w-100 fw-bold rounded p-2 text-dark" style="font-size:12px;" data-bs-toggle="pill" data-bs-target="#drawer-settings" type="button" role="tab"><i class="fas fa-cog text-secondary me-1"></i> Setup</button>
            </li>
        </ul>

        <div class="tab-content flex-grow-1 p-3 overflow-auto" id="drawer-tabContent">
            
            <div class="tab-pane fade show active h-100" id="drawer-design" role="tabpanel">

            <div class="d-flex gap-2 mb-3">
                <button class="btn fw-bold flex-fill shadow-sm" style="background:#ffc107;border:1px solid #d97706;border-radius:8px;padding:8px 5px;font-size:11px;color:#000" onclick="openPostalScanner()"><i class="fas fa-barcode me-1"></i> SCAN TRACKERS</button>
                <button class="btn fw-bold flex-fill shadow-sm" style="background:#ffc107;border:1px solid #d97706;border-radius:8px;padding:8px 5px;font-size:11px;color:#000" onclick="openPostalEntry()"><i class="fas fa-plus me-1"></i> ADD TRACKERS</button>
            </div>
                
                <div class="bg-primary bg-opacity-10 border border-primary border-opacity-25 rounded-4 p-3 mb-4 shadow-sm mx-auto" style="max-width: 350px;">
                    <div class="d-flex justify-content-between align-items-center mb-2 pb-2 border-bottom border-primary border-opacity-25">
                        <h6 class="fw-bold text-primary m-0" style="font-size:11px; letter-spacing:0.5px;"><i class="fas fa-sticky-note me-1"></i> A4 PRINT MANAGER</h6>
                    </div>

                    <div id="a4-stock-display-container" class="mb-3 w-100">
                        <div class="text-center p-2 text-muted small"><i class="fas fa-spinner fa-spin text-primary me-1"></i> Loading Stock...</div>
                    </div>
                    
                    <div class="d-flex justify-content-between align-items-center mt-2 mb-3">
                        <div class="text-center w-50">
                            <div class="text-muted fw-bold text-uppercase" style="font-size:9px;">Unprinted Bottles</div>
                            <div class="fw-bolder text-dark fs-4" id="unprinted-bottles-count">0</div>
                        </div>
                        <div style="height:30px; width:1px; background:#bbd0ff;"></div>
                        <div class="text-center w-50">
                            <div class="text-muted fw-bold text-uppercase" style="font-size:9px;">Sheets Needed</div>
                            <div class="fw-bolder text-success fs-4 d-flex justify-content-center align-items-center">
                                <input type="number" id="manual-sheets-input" class="form-control text-center fw-bold text-success border-success px-1 py-0 shadow-sm me-1" style="width: 45px; height: 30px; font-size: 16px;" value="0" min="0" oninput="updatePrintPrediction(true)">
                                <span class="text-muted fw-bold" style="font-size:10px;">(<span id="exact-sheets-count">0.0</span>)</span>
                            </div>
                        </div>
                    </div>
                    
                    <label class="small fw-bold text-muted mb-1" style="font-size:10px;">SELECT PRINT MODE:</label>
                    <select id="print-qty-mode" data-user-selected="false" class="form-select form-select-sm fw-bold border-primary text-primary shadow-sm mb-3" style="font-size:11px;" onchange="updatePrintPrediction()">
                    </select>

                    <div class="d-flex justify-content-between align-items-center p-2 bg-white rounded border border-success border-opacity-50 shadow-sm">
                        <span class="fw-bold text-success" style="font-size:10px;"><i class="fas fa-check-circle me-1"></i> Printed (Waiting Dispatch):</span>
                        <span class="badge bg-success fw-bold fs-6" id="printed-bottles-count">0</span>
                    </div>

                </div>

                <h6 class="fw-bold text-dark mb-2" style="font-size:12px; letter-spacing:0.5px;">LIVE PREVIEW</h6>
                <div id="label-preview-box" class="shadow-sm mb-4 mx-auto" style="width: 100%; max-width: 350px; aspect-ratio: 210/59.4; position: relative; background: #fff; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden;">
                    <div style="position: absolute; top: 17%; left: 82%; font-size: 8px; font-weight: 800; color: #000; line-height: 1.8;">
                        <div id="prev-mrp">${savedMrp} . 00</div>
                        <div id="prev-batch">${savedBatch}</div>
                        <div id="prev-date">${defaultDate}</div>
                    </div>
                </div>

                <div class="bg-white p-3 rounded-4 border border-secondary border-opacity-10 shadow-sm mx-auto" style="max-width: 350px;">
                    <div class="d-flex justify-content-between align-items-center mb-2">
                        <label class="small fw-bold text-muted mb-0" style="font-size:11px;">PER PAGE LIMIT</label>
                        <select id="stickers-per-page" class="form-select form-select-sm fw-bold border-secondary text-dark shadow-sm" style="width:60px; height:26px; padding:2px 10px; font-size:12px;" onchange="updatePrintPrediction()">
                            <option value="1" ${savedStickersPerA4 === '1' ? 'selected' : ''}>1</option>
                            <option value="2" ${savedStickersPerA4 === '2' ? 'selected' : ''}>2</option>
                            <option value="3" ${savedStickersPerA4 === '3' ? 'selected' : ''}>3</option>
                            <option value="4" ${savedStickersPerA4 === '4' ? 'selected' : ''}>4</option>
                            <option value="5" ${savedStickersPerA4 === '5' ? 'selected' : ''}>5</option>
                        </select>
                    </div>
                    
                    <label class="small fw-bold text-muted mb-1 mt-2" style="font-size:11px;">MRP (₹)</label>
                    <input type="text" id="label-mrp" class="form-control mb-2 fw-bold border-secondary border-opacity-25" value="${savedMrp}" oninput="updateLabelPreview()">
                    
                    <label class="small fw-bold text-muted mb-1" style="font-size:11px;">BATCH NO.</label>
                    <input type="text" id="label-batch" class="form-control mb-2 fw-bold border-secondary border-opacity-25 text-uppercase" value="${savedBatch}" oninput="updateLabelPreview()">
                    
                    <label class="small fw-bold text-muted mb-1" style="font-size:11px;">DATE OF PKG</label>
                    <div class="input-group mb-4">
                        <span class="input-group-text bg-light text-primary border-secondary border-opacity-25"><i class="fas fa-calendar-alt"></i></span>
                        <input type="text" id="label-date" class="form-control fw-bold border-secondary border-opacity-25 bg-white" value="${defaultDate}" readonly onchange="updateLabelPreview()">
                    </div>
                    
                    <button class="btn w-100 fw-bold shadow text-white" style="background:#1e293b; font-size:13px; padding: 12px 0; border-radius: 12px;" onclick="printProductLabels()">
                        <i class="fas fa-file-pdf me-1 text-warning"></i> PRINT LABELS
                    </button>
                </div>
            </div>
            
            <div class="tab-pane fade h-100 flex-column justify-content-center" id="drawer-docs" role="tabpanel">
                <div class="text-center p-4 border border-dashed border-secondary border-opacity-25 rounded-4 bg-light text-muted small shadow-sm mx-auto" style="max-width: 350px;">
                    <i class="fas fa-cloud-upload-alt mb-3 text-primary opacity-50" style="font-size:40px;"></i><br>
                    <span style="font-weight:800; font-size:13px; color:#333;">Document Vault</span><br>
                    <span style="font-size:11px; line-height:1.5; display:inline-block; margin-top:5px;">Upload and store your company GST, FSSAI & other records directly to Google Drive.</span>
                    <button class="btn btn-outline-primary btn-sm rounded-pill mt-3 px-4 fw-bold" disabled>Coming Soon</button>
                </div>
            </div>
            
            <div class="tab-pane fade h-100" id="drawer-settings" role="tabpanel">
                <div class="bg-white p-4 rounded-4 border border-secondary border-opacity-10 shadow-sm text-center mx-auto mt-3" style="max-width: 350px;">
                    <div class="mb-3">
                        <div class="rounded-circle bg-secondary bg-opacity-10 d-inline-flex align-items-center justify-content-center" style="width:60px; height:60px;">
                            <i class="fas fa-truck text-secondary fs-3"></i>
                        </div>
                    </div>
                    <h6 class="fw-bold text-dark mb-2" style="font-size:14px;">Courier Settings</h6>
                    <p class="text-muted mb-4" style="font-size:11px;">Manage delivery partners, state zones, base cost and margin rates.</p>
                    
                    <button class="btn btn-dark w-100 fw-bold rounded-pill shadow-sm py-2" onclick="openSettingsModal();">
                        <i class="fas fa-sliders-h me-1 text-warning"></i> Open Settings
                    </button>
                    <a href="https://production.kafaklife.com/kafak-business/" target="_blank" rel="noopener noreferrer" class="btn btn-outline-dark w-100 fw-bold rounded-pill py-2 mt-3">
                        <i class="fas fa-database me-1"></i> Kafak Business Database
                    </a>
                    <button class="btn btn-outline-dark w-100 fw-bold rounded-pill py-2 mt-3" onclick="openPincodeSetup()"><i class="fas fa-map-marker-alt me-1"></i> Pincode / Post offices</button>
                </div>
            </div>
            
        </div>
    </div>
    
    <style>
        .flatpickr-calendar { z-index: 3000 !important; }
        #drawer-tabs .nav-link.active { background: #fff !important; box-shadow: 0 2px 4px rgba(0,0,0,0.05); }
        #settingsModal { z-index: 10000 !important; }
        .modal-backdrop { z-index: 1000 !important; }
    </style>
    `;

    $('body').append(drawerHtml);

    if ((businessApi ? localStorage.getItem('kafakAdminRole') !== 'master' : localStorage.getItem('kafakAdminUser') !== 'master')) {
        $('#tab-btn-settings').hide();
    }

    refreshLabelBatch();

    if (typeof flatpickr !== 'undefined') {
        flatpickr("#label-date", {
            dateFormat: "d / m / y",
            defaultDate: today,
            disableMobile: true
        });
    }
}

// 🔥 ADVANCED SMART PRINT PREDICTOR (FIXED LOOSE STICKER BUG)
window.updatePrintPrediction = async function (isManualSheetChange = false) {
    let selectBox = document.getElementById('stickers-per-page');
    if (!selectBox) return;

    let ratio = parseInt(selectBox.value) || 5;
    localStorage.setItem('stickersPerA4', ratio);

    if (!window.globalInventoryDB) {
        let el = document.getElementById('a4-stock-display-container') || document.getElementById('a4-stock-display');
        if (el) el.innerHTML = `<i class="fas fa-spinner fa-spin text-primary"></i> Loading...`;
        return;
    }

    let unprintedStickers = 0;
    let printedStickers = 0;
    let db = window.globalInventoryDB;
    let stkDB = db.sticker || { total: 0, start: "", exempt: 0, countOffset: 0 };

    let isStarted = stkDB.start ? true : false;
    let startMs = isStarted ? new Date(stkDB.start).getTime() : 0;
    let usedStickers = 0;

    let pendingUpdates = JSON.parse(localStorage.getItem('pendingUpdates') || "[]");

    if (!businessApi && typeof allOrders !== 'undefined' && allOrders.length > 0) {
        allOrders.forEach(o => {
            let localStatusUpdate = pendingUpdates.find(u => u.oid === o.orderid && u.action !== 'meta' && u.action !== 'paidNum');
            let status = localStatusUpdate && localStatusUpdate.status ? localStatusUpdate.status : String(o.Status || 'Pending').trim();

            let localMeta = pendingUpdates.find(u => u.oid === o.orderid && u.action === 'meta' && u.meta !== undefined);
            let metaStr = String((localMeta && localMeta.meta !== undefined) ? localMeta.meta : (o.adminMeta || ''));
            let qty = parseInt(o.quantity) || parseInt(o.Quantity) || 1;

            if (status === 'Paid') {
                if (!metaStr.includes('S')) unprintedStickers += qty;
                else printedStickers += qty;
            }

            if (isStarted) {
                let oDateRaw = o.timestamp || o['Paid Date'] || o.Date;
                if (oDateRaw) {
                    let oDate = new Date(oDateRaw);
                    if (isNaN(oDate.getTime()) && typeof parseOrderDate === 'function') oDate = parseOrderDate(oDateRaw);
                    let pTimeMatch = metaStr.match(/P_(\d+)/);
                    let printTime = pTimeMatch ? parseInt(pTimeMatch[1]) : oDate.getTime();

                    if (metaStr.includes('S') && printTime >= startMs) {
                        usedStickers += qty;
                    }
                }
            }
        });
    }

    if(businessApi){
        try{const usage=await loadBusinessInventoryUsage();unprintedStickers=usage.printStats.unprinted;printedStickers=usage.printStats.printed;usedStickers=usage.counts.sticker||0;}
        catch(error){const target=document.getElementById('a4-stock-display-container')||document.getElementById('a4-stock-display');if(target)target.textContent=error.message;return;}
    }

    // 🔥 BUG FIX: Removed reliance on avgUsage for stickers. Always use strict ratio (e.g. 5)
    let historicalRatio = 5;
    let countOffset = parseFloat(stkDB.countOffset) || 0;

    // 1. ആകെ ഉപയോഗിച്ച സ്റ്റിക്കറുകൾ (സിസ്റ്റം + മാനുവൽ)
    let totalStickersUsed = isStarted ? (usedStickers + countOffset) : 0;
    if (totalStickersUsed < 0) totalStickersUsed = 0;

    // 2. വാങ്ങിയ ആകെ ഷീറ്റുകളിൽ നിന്നുള്ള മൊത്തം സ്റ്റിക്കർ കപ്പാസിറ്റി
    let totalSheetsPurchased = parseFloat(stkDB.total || 0);
    let exemptSheets = parseFloat(stkDB.exempt || 0);
    let netAvailableSheets = totalSheetsPurchased - exemptSheets;
    let totalCapacityStickers = netAvailableSheets * historicalRatio;

    // 3. ബാക്കിയുള്ള സ്റ്റിക്കറുകൾ
    let remainingStickers = Math.round(totalCapacityStickers - totalStickersUsed);

    // 4. ഇതിനെ ഷീറ്റും ലൂസുമാക്കി മാറ്റുന്നു
    let fullSheets = Math.floor(remainingStickers / historicalRatio);
    let looseStickers = remainingStickers >= 0 ? Math.round(remainingStickers % historicalRatio) : 0;

    window.currentLooseStickers = looseStickers;

    let actualLabelsToPrint = Math.max(0, unprintedStickers - looseStickers);
    let exactNeededSheets = actualLabelsToPrint / ratio;
    let defaultSheets = Math.ceil(exactNeededSheets);

    let sheetsInput = document.getElementById('manual-sheets-input');
    if (sheetsInput && !isManualSheetChange) {
        sheetsInput.value = defaultSheets;
    }
    let manualSheets = sheetsInput ? (parseInt(sheetsInput.value) || 0) : defaultSheets;

    if (document.getElementById('unprinted-bottles-count')) {
        document.getElementById('unprinted-bottles-count').innerText = unprintedStickers;
        document.getElementById('printed-bottles-count').innerText = printedStickers;
        if (document.getElementById('exact-sheets-count')) document.getElementById('exact-sheets-count').innerText = exactNeededSheets.toFixed(1);
    }

    let modeBox = document.getElementById('print-qty-mode');
    let targetPrintCount = isManualSheetChange ? (manualSheets * ratio) : (modeBox?.dataset.userSelected === 'true' && modeBox.value ? parseInt(modeBox.value) : Math.ceil(actualLabelsToPrint / ratio) * ratio);

    if (modeBox) {
        let totalNeeded = actualLabelsToPrint;
        let optionsHtml = '';

        if (totalNeeded > 0) {
            optionsHtml += `<optgroup label="--- Auto Calculation ---">`;
            let totalIfFilled = Math.ceil(totalNeeded / ratio) * ratio;
            let extraStickers = totalIfFilled - totalNeeded;

            optionsHtml += `<option value="${totalIfFilled}" ${targetPrintCount === totalIfFilled ? 'selected' : ''}>Full A4 Sheets (${totalIfFilled} Stk) - ${extraStickers} എണ്ണം അധികം പ്രിന്റ് ആകും</option>`;

            if (extraStickers > 0) {
                optionsHtml += `<option value="${totalNeeded}" ${targetPrintCount === totalNeeded ? 'selected' : ''}>Exact Need (${totalNeeded} Stk) - അവസാന എ4-ൽ ${extraStickers} എണ്ണം ബ്ലാങ്ക് ആയിരിക്കും</option>`;
            }
            optionsHtml += `</optgroup>`;
        } else {
            let selZero = (targetPrintCount === 0) ? 'selected' : '';
            let zeroText = unprintedStickers > 0 ? `✅ Use Loose Stickers (0 Print Needed)` : `✅ All Caught Up (0 Stk)`;
            optionsHtml += `<option value="0" ${selZero}>${zeroText}</option>`;
        }

        optionsHtml += `<optgroup label="--- Manual Copies ---">`;
        for (let i = 1; i <= ratio; i++) {
            let sel = (targetPrintCount === i) ? 'selected' : '';
            optionsHtml += `<option value="${i}" ${sel}>Print ${i} Sticker(s)</option>`;
        }
        for (let i = 2; i <= 20; i++) {
            let labels = i * ratio;
            let sel = (targetPrintCount === labels) ? 'selected' : '';
            optionsHtml += `<option value="${labels}" ${sel}>Print ${i} Full A4 (${labels} Stk)</option>`;
        }

        if (isManualSheetChange && (manualSheets > 20 || manualSheets === 0)) {
            optionsHtml += `<option value="${manualSheets * ratio}" selected>Custom: ${manualSheets} Sheets (${manualSheets * ratio} Stk)</option>`;
        }

        optionsHtml += `</optgroup>`;
        modeBox.innerHTML = optionsHtml;
        modeBox.value = String(targetPrintCount);
        modeBox.onchange = () => { modeBox.dataset.userSelected = 'true'; updatePrintPrediction(); };
    }

    let selectedPrintCount = isManualSheetChange ? (manualSheets * ratio) : (parseInt(modeBox ? modeBox.value : actualLabelsToPrint) || 0);

    if (!isManualSheetChange && sheetsInput) {
        sheetsInput.value = Math.ceil(selectedPrintCount / ratio);
    }

    let newLooseBalance = Math.max(0, (looseStickers + selectedPrintCount) - unprintedStickers);

    let consumedSheets = Math.ceil(selectedPrintCount / ratio);
    let newWhiteSheetsBalance = Math.max(0, fullSheets - consumedSheets);

    let afterPrintMsg = '';
    if (unprintedStickers > 0 || selectedPrintCount > 0) {
        if (newLooseBalance > 0) {
            afterPrintMsg = `<span class="mt-1 opacity-75" style="font-size:9.5px; color:#b45309; font-weight:600;">
                <i class="fas fa-copy"></i> പ്രിന്റ് കഴിഞ്ഞാൽ ബാക്കി വരുന്ന സ്റ്റിക്കറുകൾ: <span class="fw-bolder text-danger" style="font-size:10px;">${newLooseBalance}</span> എണ്ണം.
            </span>`;
        } else {
            afterPrintMsg = `<span class="mt-1 opacity-75" style="font-size:9.5px; color:#198754; font-weight:600;">
                <i class="fas fa-check-circle"></i> പ്രിന്റ് കഴിഞ്ഞാൽ സ്റ്റിക്കറുകൾ ഒന്നും ബാക്കി വരില്ല (0).
            </span>`;
        }
    }

    let stockHtml = `
        <div class="d-flex flex-column align-items-end gap-2 w-100 mt-2">
            <div class="d-flex align-items-center justify-content-between p-2 rounded shadow-sm w-100" 
                 style="background:#fff3cd; border:1px solid #ffe69c; transition:0.2s;" 
                 onmouseover="this.style.background='#ffecb5'" onmouseout="this.style.background='#fff3cd'">
                <div class="d-flex flex-column">
                    <span class="fw-bold" style="font-size:11px; color:#b45309;">
                        <i class="fas fa-cut me-1"></i> മുൻപ് മുറിച്ച <span class="badge bg-white text-danger border border-danger mx-1" style="font-size:12px;">${looseStickers}</span> സ്റ്റിക്കര്‍ ബാക്കിയുണ്ട്
                    </span>
                    ${afterPrintMsg}
                </div>
                <span class="badge bg-warning text-dark p-1 ms-1 shadow-sm" style="font-size:9px; cursor:pointer;" onclick="editStickerStock('loose', ${looseStickers}, ${historicalRatio})" title="എണ്ണം മാറ്റാൻ ക്ലിക്ക് ചെയ്യുക"><i class="fas fa-edit"></i> എഡിറ്റ്</span>
            </div>

            <div class="d-flex align-items-center justify-content-between p-2 rounded shadow-sm w-100" 
                 style="background:#f8f9fa; border:1px solid #dee2e6; transition:0.2s;" 
                 onmouseover="this.style.background='#e9ecef'" onmouseout="this.style.background='#f8f9fa'">
                <div class="d-flex flex-column">
                    <span class="fw-bold text-dark" style="font-size:11px;">
                        <i class="fas fa-layer-group text-primary me-1"></i> പുതിയ വെള്ള ഷീറ്റ് <span class="badge bg-primary text-white mx-1" style="font-size:12px;">${fullSheets}</span> എണ്ണം ഇനിയുണ്ട്
                    </span>
                    <span class="mt-1 opacity-75" style="font-size:9.5px; color:#0f172a; font-weight:600;">
                        <i class="fas fa-print"></i> പ്രിന്റ് കഴിഞ്ഞാൽ ബാക്കി ഷീറ്റുകൾ: <span class="fw-bolder text-primary" style="font-size:10px;">${newWhiteSheetsBalance}</span> എണ്ണം.
                    </span>
                </div>
                <span class="badge bg-light text-primary border border-primary p-1 ms-1 shadow-sm" style="font-size:9px; cursor:pointer;" onclick="editStickerStock('sheets', ${fullSheets}, ${historicalRatio})" title="ടോട്ടൽ സ്റ്റോക്ക് മാറ്റാൻ ക്ലിക്ക് ചെയ്യുക"><i class="fas fa-edit"></i> മാറ്റുക</span>
            </div>
        </div>
    `;

    let oldDisplay = document.getElementById('a4-stock-display');
    if (oldDisplay) {
        let parentBadge = oldDisplay.closest('.badge');
        if (parentBadge) {
            let wrapper = document.createElement('div');
            wrapper.id = 'a4-stock-display-container';
            wrapper.innerHTML = stockHtml;
            parentBadge.replaceWith(wrapper);
        } else {
            oldDisplay.innerHTML = stockHtml;
        }
    } else {
        let newDisplay = document.getElementById('a4-stock-display-container');
        if (newDisplay) newDisplay.innerHTML = stockHtml;
    }
};
async function refreshLabelBatch() {
    if (businessApi) {
        const field=document.getElementById('label-batch');
        if(field){field.value='';field.placeholder='Loading current batch...';updateLabelPreview();
            businessApi.request('/admin/salary-batches').then(({batches})=>{
                if(!field.isConnected||field.value)return;
                const batch=batches.find(b=>b.Status==='Open'&&b.Product==='Vanthen');
                field.value=batch?.['Batch Number']||'';
                field.placeholder=field.value?'':'No open batch number - create a batch first';
                updateLabelPreview();
            }).catch(()=>{if(field.isConnected&&!field.value)field.placeholder='Batch unavailable - retry before printing';});
        }
    }
}

window.toggleLeftDrawer = function () {
    let drawer = $('#left-drawer');
    let overlay = $('#left-drawer-overlay');

    if (drawer.hasClass('open') || drawer.css('left') === '0px') {
        drawer.removeClass('open').css('left', '-100%');
        overlay.fadeOut(200);
    } else {
        refreshLabelBatch();
        if (typeof updatePrintPrediction === 'function') updatePrintPrediction();
        drawer.addClass('open').css('left', '0px');
        overlay.fadeIn(200);
    }
}

window.updateLabelPreview = function () {
    let mrp = $('#label-mrp').val();
    let batch = $('#label-batch').val().toUpperCase();
    let date = $('#label-date').val();

    $('#prev-mrp').text(`${mrp} . 00`);
    $('#prev-batch').text(batch);
    $('#prev-date').text(date);

    localStorage.setItem('label_mrp', mrp);
    localStorage.setItem('label_batch', batch);
}

// 🔥 PRINT LABELS & DEDUCT EXACT STOCK (FIXED LOOSE STICKER LOGIC)
window.printProductLabels = function () {
    let mrp = $('#label-mrp').val();
    let batch = $('#label-batch').val().toUpperCase();
    let date = $('#label-date').val();

    // 🔥 FIX 1: 0 പ്രിന്റ് ചെയ്യാനും അനുവദിക്കുന്നു
    let printCount = parseInt($('#print-qty-mode').val()) || 0;
    let stickersPerPage = parseInt($('#stickers-per-page').val()) || 5;

    if (!mrp || !batch || !date) {
        showToast('error', 'Please fill all fields');
        return;
    }

    let ordersToUpdate = [];

    // 🔥 FIX 2: പുതിയതായി പ്രിന്റ് അടിച്ചതും കയ്യിലിരിക്കുന്നതുമായ സ്റ്റിക്കറുകൾ കൂട്ടുന്നു!
    let looseStickers = window.currentLooseStickers || 0;
    let labelsNeeded = printCount + looseStickers;

    if (labelsNeeded <= 0) {
        showToast('warning', 'No labels needed or selected!');
        return;
    }

    if (typeof allOrders !== 'undefined') {
        let pendingUpdates = JSON.parse(localStorage.getItem('pendingUpdates') || "[]");

        let pendingOrders = allOrders.filter(o => {
            let status = String(o.Status || 'Pending').trim();
            let localMeta = pendingUpdates.find(u => u.oid === o.orderid && u.action === 'meta' && u.meta !== undefined);
            let metaStr = String((localMeta && localMeta.meta !== undefined) ? localMeta.meta : (o.adminMeta || ''));
            return status === 'Paid' && !metaStr.includes('S');
        });

        // പഴയ ഓർഡറുകൾക്ക് ആദ്യം സ്റ്റിക്കർ കൊടുക്കാൻ reverse ചെയ്യുന്നു
        pendingOrders.reverse().forEach(o => {
            if (labelsNeeded <= 0) return;

            let qty = parseInt(o.quantity) || parseInt(o.Quantity) || 1;

            let existingIndex = pendingUpdates.findIndex(u => u.oid === o.orderid && u.action === 'meta' && u.meta !== undefined);
            let currentMeta = String(o.adminMeta || '');
            if (existingIndex > -1) currentMeta = pendingUpdates[existingIndex].meta;

            let newMeta = currentMeta ? currentMeta + " S" : "S";

            o.adminMeta = newMeta;

            if (existingIndex > -1) {
                pendingUpdates[existingIndex].meta = newMeta;
            } else {
                pendingUpdates.push({
                    oid: o.orderid, action: 'meta', meta: newMeta, oldMeta: currentMeta, status: o.Status, time: new Date().getTime()
                });
            }

            ordersToUpdate.push({ oid: o.orderid, action: 'meta', meta: newMeta });
            labelsNeeded -= qty;
        });

        localStorage.setItem('pendingUpdates', JSON.stringify(pendingUpdates));
        localStorage.setItem('allOrdersCache', JSON.stringify(allOrders));
    }

    // 🔥 STEP 2: പ്രിന്റ് വിൻഡോ തുറക്കുന്നു (പ്രിന്റ് ചെയ്യാൻ എണ്ണം ഉണ്ടെങ്കിൽ മാത്രം)
    if (printCount > 0) {
        let printWin = window.open('', 'LabelPrintWindow', 'width=800,height=900');

        let html = `<html><head><title>KAFAK Product Labels</title>
        <link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@600;700;800&display=swap" rel="stylesheet">
        <style>
            @media print {
                @page { size: 210mm 297mm; margin: 0 !important; padding: 0 !important; }
                html, body { width: 210mm; height: 297mm; margin: 0 !important; padding: 0 !important; }
            }
            * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; color-adjust: exact !important; box-sizing: border-box !important; }
            body { margin: 0; padding: 0; background: #fff; overflow: hidden; }
            .label-container { width: 210mm; height: 59.4mm; position: relative; overflow: hidden; display: block; border: none; }
            .label-bg { width: 100%; height: 100%; object-fit: cover; position: absolute; top: 0; left: 0; z-index: 1; image-rendering: -webkit-optimize-contrast; image-rendering: high-quality; }
            .text-overlay { position: absolute; top: 10.5mm; left: 174mm; z-index: 10; font-size: 10px; color: #000; line-height: 1.2; letter-spacing: 0.5px; font-family: 'Montserrat', sans-serif !important; font-weight: 700; }
        </style>
        </head><body>`;

        for (let i = 0; i < printCount; i++) {
            html += `
            <div class="label-container">
                <img src="label_design.jpg" class="label-bg" />
                <div class="text-overlay">
                    <div>${mrp} . 00</div>
                    <div>${batch}</div>
                    <div>${date}</div>
                </div>
            </div>`;
        }

        html += `</body></html>`;

        printWin.document.write(html);
        printWin.document.close();

        setTimeout(() => {
            printWin.focus();
            printWin.print();
        }, 1000);
    } else {
        showToast('success', 'Marked as Printed using Loose Stickers! ✅');
    }

    // ലെഫ്റ്റ് ഡ്രോയറിലെ എണ്ണവും, ലൈവ് സ്റ്റോക്കും മാറാൻ
    setTimeout(() => {
        if (typeof updatePrintPrediction === 'function') updatePrintPrediction();
        if (typeof renderLiveStockTracker === 'function') renderLiveStockTracker();
        updateSyncButtonUI();
        filterOrders(false); // UI യിൽ തൽക്ഷണം മാറ്റങ്ങൾ വരാൻ
    }, 500);
}

// 🔥 RESEND ORDER LOGIC (Message column & Expense Description updated with Dates - Return Free)
window.handleResendOrder = function (oid, index) {
    let order = allOrders[index];
    if (!order) return;

    confirmAction(`Ee order Return vannathano? Veendum ayakkan (Resend) mattano?`, () => {

        let oldTracking = order.tracking || 'No Tracking';
        let oldProvider = order.provider || order.Courier_Provider || 'Courier';

        // 🔥 Dispatched Date-um Delivered Date-um edukkunnu
        let dispDateStr = order['Dispatched Date'] ? KafakDates.format(order['Dispatched Date'],true) : '';
        let delDateStr = order['Delivered Date'] ? KafakDates.format(order['Delivered Date'],true) : '';

        // Randu date-um undenkil cherthu oru string aakkunnu
        let dateInfo = dispDateStr ? `Disp: ${dispDateStr}` : '';
        if (delDateStr) dateInfo += ` | Del: ${delDateStr}`;
        if (!dateInfo) dateInfo = 'Unknown Date';

        if (typeof openDashboard === 'function') openDashboard();

        let tabTrigger = new bootstrap.Tab(document.querySelector('#tab-expense'));
        tabTrigger.show();

        setTimeout(() => {
            $('#exp-category').val('Courier');
            $('#exp-vendor').val(oldProvider);

            // 🔥 മാറ്റം വരുത്തിയ ഭാഗം: Return Charge ഫ്രീ ആയതുകൊണ്ട് ഡിഫോൾട്ട് ആയി 0 കൊടുത്തു!
            $('#exp-amount').val(0);

            // 🔥 Expense Description-il dates koodi auto-fill cheyyunnu
            $('#exp-desc').val(`Return Loss | Ord: ${order.orderid.slice(-5)} | Trk: ${oldTracking} | ${dateInfo}`);

            $('#expense-form').css('border', '2px solid #f59e0b').css('padding', '10px').css('border-radius', '15px');

            // 🔥 Message column-lekk povulla text (Dates ulppede)
            let historyString = `[Old Courier: ${oldProvider} - ${oldTracking} (${dateInfo})]`;

            // Local datayilum thalkshanam kanikkan
            order.message = order.message ? order.message + " \n" + historyString : historyString;

            // Pazhaya datukal local memory-il ninnum maaykkunnu
            order['Dispatched Date'] = '';
            order['Delivered Date'] = '';

            updateAdminMeta(oid, 'resend', '');

            // updateOrder vazhi message sheet-lekk ayakkunnu
            updateOrder(oid, 'Paid', '', true, '', historyString);

            showToast('info', 'Return Marked! Tracking & Dates saved 📦');
        }, 500);
    });
}

// 🔥 FIX 1: Dynamic Rate Parser (Integer Strict Type Fix)
window.parseDynamicRate = function (rateString, qty) {
    if (!rateString) return 0;
    if (!isNaN(rateString)) return parseFloat(rateString);

    let numQty = parseInt(qty) || 1;
    let rates = String(rateString).split(',');
    let matchedRate = 0;
    for (let i = 0; i < rates.length; i++) {
        let parts = rates[i].split(':');
        if (parts.length === 2) {
            let q = parseInt(parts[0].trim());
            let r = parseFloat(parts[1].trim());
            if (q === numQty) return r;
            if (q < numQty) matchedRate = r;
        }
    }
    return matchedRate;
};

// 🔥 മാർജിൻ ഉൾപ്പെടെയുള്ള കൊറിയർ ചിലവ് കണ്ടുപിടിക്കാൻ
function getCourierRate(state, provider, qty) {
    let s = String(state || '').toUpperCase().trim();
    let p = String(provider || '').toUpperCase().trim();
    let q = parseInt(qty) || 1;

    let courierTotal = 0;

    if (typeof courierRates !== 'undefined') {
        // 🔥 DTDC മാറ്റി DEFAULT സപ്പോർട്ട് കൊണ്ടുവന്നു
        let zoneData = (p ? (courierRates[`${s} ${p}`] || courierRates[`${s}_${p}`]) : null)
            || courierRates[`${s} DEFAULT`]
            || courierRates[`${s}_DEFAULT`]
            || courierRates[s]
            || courierRates['REST OF INDIA DEFAULT']
            || courierRates['REST OF INDIA'];

        if (zoneData && typeof zoneData === 'object' && zoneData.baseRate !== undefined) {
            let base = window.parseDynamicRate(zoneData.baseRate, q);
            let margin = window.parseDynamicRate(zoneData.serviceCharge, q);
            courierTotal = base + margin;
        } else if (zoneData && zoneData[q] !== undefined) {
            courierTotal = Number(zoneData[q]);
        }
    }

    if (courierTotal === 0) courierTotal = (q * 60) + 20;
    return courierTotal;
}

// 🔥 മാർജിൻ ഇല്ലാതെ യഥാർത്ഥ കൊറിയർ ചിലവ് (Base Rate) മാത്രം കണ്ടുപിടിക്കാൻ
function getBaseCourierRate(state, provider, qty) {
    let s = String(state || '').toUpperCase().trim();
    let p = String(provider || '').toUpperCase().trim();
    let q = parseInt(qty) || 1;

    let courierBase = 0;

    if (typeof courierRates !== 'undefined') {
        let zoneData = (p ? (courierRates[`${s} ${p}`] || courierRates[`${s}_${p}`]) : null)
            || courierRates[`${s} DEFAULT`]
            || courierRates[`${s}_DEFAULT`]
            || courierRates[s]
            || courierRates['REST OF INDIA DEFAULT']
            || courierRates['REST OF INDIA'];

        if (zoneData && typeof zoneData === 'object' && zoneData.baseRate !== undefined) {
            courierBase = window.parseDynamicRate(zoneData.baseRate, q);
        } else if (zoneData && zoneData[q] !== undefined) {
            courierBase = Number(zoneData[q]);
        }
    }

    if (courierBase === 0) {
        let total = getCourierRate(state, provider, qty);
        courierBase = total > 20 ? total - 20 : total;
    }

    return courierBase;
}

window.jumpToCurrentMonth = function () {
    selectedDate = new Date();
    changeDashDate();
};



// ടാബ് മാറ്റാൻ
window.toggleOfflineForm = function () {
    let type = document.querySelector('input[name="saleType"]:checked').value;
    if (type === 'offline') {
        document.getElementById('form-offline').style.display = 'block';
        document.getElementById('form-partner').style.display = 'none';
        calcOfflineTotal();
    } else {
        document.getElementById('form-offline').style.display = 'none';
        document.getElementById('form-partner').style.display = 'block';
        calcPartnerTotal();
    }
}

// ഡ്രോപ്പ്ഡൗൺ മാറ്റുമ്പോൾ വില ഓട്ടോമാറ്റിക് ആയി വരാൻ
window.updateOfflineFields = function () {
    let opt = document.getElementById('off-item').options[document.getElementById('off-item').selectedIndex];
    document.getElementById('off-price').value = opt.getAttribute('data-price');
    document.getElementById('off-cost').value = opt.getAttribute('data-cost');
    calcOfflineTotal();
}

// ലോക്കൽ സെയിൽ കാൽക്കുലേഷൻ
window.calcOfflineTotal = function () {
    let price = parseInt(document.getElementById('off-price').value) || 0;
    let cost = parseInt(document.getElementById('off-cost').value) || 0;
    let qty = parseInt(document.getElementById('off-qty').value) || 1;

    let tot = price * qty;
    let prof = tot - (cost * qty);

    document.getElementById('final-total').innerText = tot.toLocaleString();
    document.getElementById('profit-display').innerText = `Profit Margin: ₹${prof.toLocaleString()}`;
}

// പാർട്ണർ സെയിൽ കാൽക്കുലേഷൻ
window.calcPartnerTotal = function () {
    let grams = parseFloat(document.getElementById('part-grams').value) || 0;
    let rate = parseFloat(document.getElementById('part-rate').value) || 0;
    let margin = parseFloat(document.getElementById('part-margin').value) || 0;

    let sp = rate + margin;
    document.getElementById('part-sp').innerText = sp;

    let kg = grams / 1000;
    let tot = Math.round(kg * sp);
    let prof = Math.round(kg * margin);

    document.getElementById('final-total').innerText = tot.toLocaleString();
    document.getElementById('profit-display').innerText = `Company Profit: ₹${prof.toLocaleString()}`;
}

// ഡാറ്റാബേസിലേക്ക് സേവ് ചെയ്യാൻ
function submitDirectSale(data) {
    Swal.fire({ title: 'Adding to Accounts...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

    adminServiceFetch(scriptURL, {
        method: 'POST',
        body: JSON.stringify({ action: 'submitOffline', data: data })
    })
        .then(res => res.json())
        .then(res => {
            if (res.result === 'success') {
                Swal.fire('Saved!', 'Amount added to company accounts.', 'success');
                fetchOrders(true); // സ്ക്രീൻ റിഫ്രഷ് ചെയ്യുന്നു
            } else {
                Swal.fire('Error', 'Failed to save', 'error');
            }
        }).catch(error => Swal.fire({icon:'error',title:'Sale not saved',text:error.message}));
}



// 🔥 DELETE OFFLINE SALE
window.deleteOfflineSale = function (oid) {
    confirmAction("Are you sure you want to delete this sale completely?", () => {
        Swal.fire({ title: 'Deleting...', didOpen: () => Swal.showLoading() });
        adminServiceFetch(scriptURL, {
            method: 'POST',
            body: JSON.stringify({ action: 'deleteOrder', oid: oid })
        }).then(res => res.json()).then(res => {
            if (res.result === 'success') {
                Swal.fire('Deleted!', 'The entry has been removed.', 'success');
                fetchOrders(true); // ഫുൾ ഡാറ്റ റീഫ്രഷ് ചെയ്യുന്നു
            } else {
                Swal.fire('Error', 'Failed to delete', 'error');
            }
        });
    });
}


//---------------new

// 🔥 1. UNIFIED CREATE & EDIT WINDOW FOR DIRECT SALES (With Clear Delete Indication)
window.showOfflineSaleModal = async function (editOid = null) {
    let saleOptions = null;
    if (businessApi) {
        try { saleOptions = await businessApi.request('/admin/sale-options'); }
        catch (error) { Swal.fire({icon:'error',title:'Sale options unavailable',text:error.message}); return; }
    }
    let o = null;
    if (editOid) o = allOrders.find(x => x.orderid === editOid);

    let isPartner = o ? (o.house === 'Partner Bulk') : false;
    let isMasterUser = (businessApi ? localStorage.getItem('kafakAdminRole') === 'master' : localStorage.getItem('kafakAdminUser') === 'master');

    let savedRate = (typeof courierRates !== 'undefined' && courierRates.partnerRate) ? courierRates.partnerRate : 170;
    let savedMargin = (typeof courierRates !== 'undefined' && courierRates.partnerMargin) ? courierRates.partnerMargin : 50;
    if(saleOptions){savedRate=saleOptions.partnerRate;savedMargin=saleOptions.partnerMargin;}

    let offName = o ? (o.name === 'Walk-in Customer' ? '' : o.name) : '';
    let offQty = o ? o.quantity : 1;
    let offPrice = 650, offCost = 330;
    if (o && !isPartner) {
        offPrice = Math.round((o.grandTotal || o.Grand_Total) / offQty);
        offCost = Math.round(o.Product_Base_Cost / offQty);
    }

    let partName = o && isPartner ? o.name.replace('Partner:', '').trim() : 'Salam';
    let partGrams = '';
    let partRate = savedRate;
    let partMargin = savedMargin;
    if (o && isPartner && o.message) {
        let match = o.message.match(/(\d+)gm/);
        if (match) partGrams = match[1];
        let rMatch = o.message.match(/₹(\d+)\+(\d+)/);
        if (rMatch) { partRate = parseInt(rMatch[1]); partMargin = parseInt(rMatch[2]); }
    }

    // 🔥 NEW: Clear Visual Indication for Receipt Removal
    let receiptUI = '';
    if (o && o.receipt && String(o.receipt).trim() !== '') {
        receiptUI = `
            <div id="existing-receipt-box" class="mb-2 p-2 bg-success bg-opacity-10 border border-success border-opacity-25 rounded d-flex justify-content-between align-items-center">
                <a href="${o.receipt}" target="_blank" class="fw-bold text-success text-decoration-none" style="font-size:11px;"><i class="fas fa-image"></i> View Current Receipt</a>
                <button type="button" class="btn btn-sm btn-danger py-0 px-2 shadow-sm" onclick="$('#existing-receipt-box').fadeOut(200, function(){$('#receipt-removed-msg').fadeIn(200);}); $('#remove-receipt-flag').val('true');"><i class="fas fa-trash"></i> Remove</button>
            </div>
            <div id="receipt-removed-msg" class="mb-2 p-2 bg-danger bg-opacity-10 border border-danger border-opacity-25 rounded text-danger fw-bold shadow-sm" style="display:none; font-size:11px;">
                <i class="fas fa-exclamation-circle me-1"></i> Receipt marked for deletion! (Update to save)
            </div>
            <input type="hidden" id="remove-receipt-flag" value="false">
        `;
    } else {
        receiptUI = `<input type="hidden" id="remove-receipt-flag" value="false">`;
    }

    let deleteBtn = (editOid && isMasterUser) ? `<hr class="border-secondary border-opacity-25"><button type="button" class="btn btn-outline-danger w-100 mt-2 fw-bold shadow-sm py-2" style="border-radius:12px; font-size:13px;" onclick="deleteOfflineSale('${editOid}')"><i class="fas fa-trash-alt"></i> DELETE ENTRY</button>` : '';

    let html = `
    <div style="text-align:left; font-size:13px;">
        <div class="d-flex justify-content-center mb-3 gap-2">
            <input type="radio" class="btn-check" name="saleType" id="sale-offline" value="offline" autocomplete="off" ${!isPartner ? 'checked' : ''} onchange="toggleOfflineForm()">
            <label class="btn btn-outline-primary btn-sm rounded-pill px-3 fw-bold" for="sale-offline">🛍️ Local Sale</label>

            <input type="radio" class="btn-check" name="saleType" id="sale-partner" value="partner" autocomplete="off" ${isPartner ? 'checked' : ''} onchange="toggleOfflineForm()">
            <label class="btn btn-outline-primary btn-sm rounded-pill px-3 fw-bold" for="sale-partner">🤝 Partner Bulk</label>
        </div>

        <div id="form-offline" style="display:${!isPartner ? 'block' : 'none'};">
            <label class="fw-bold mb-1 small text-muted">Customer Name (Optional)</label>
            <input type="text" id="off-name" class="form-control mb-2 fw-bold border-secondary border-opacity-25" value="${offName}" placeholder="Walk-in Customer">
            
            <label class="fw-bold mb-1 small text-muted">Select Item</label>
            <select id="off-item" class="form-select mb-2 fw-bold border-secondary border-opacity-25" onchange="updateOfflineFields()">
                <option value="650g Bottle" data-price="650" data-cost="330">🍯 650g Bottle</option>
                <option value="500g Bottle" data-price="500" data-cost="250">🍯 500g Bottle</option>
                <option value="300g Bottle" data-price="300" data-cost="150">🍯 300g Bottle</option>
                <option value="1Kg Bottle" data-price="1000" data-cost="500">🍯 1Kg Bottle</option>
                <option value="Custom Item" data-price="0" data-cost="0">✏️ Custom Item...</option>
            </select>
            
            <div class="row g-2 mb-2">
                <div class="col-6">
                    <label class="fw-bold mb-1 small text-muted">Selling Price (₹)</label>
                    <input type="number" id="off-price" class="form-control fw-bold border-secondary border-opacity-25 text-primary" value="${offPrice}" oninput="calcOfflineTotal()">
                </div>
                <div class="col-6">
                    <label class="fw-bold mb-1 small text-muted">Base Cost (₹)</label>
                    <input type="number" id="off-cost" class="form-control fw-bold border-secondary border-opacity-25 text-danger" value="${offCost}" oninput="calcOfflineTotal()">
                </div>
            </div>
            
            <label class="fw-bold mb-1 small text-muted">Quantity (No of Bottles)</label>
            <input type="number" id="off-qty" class="form-control mb-3 fw-bold border-secondary border-opacity-25" value="${offQty}" min="1" oninput="calcOfflineTotal()">
        </div>

        <div id="form-partner" style="display:${isPartner ? 'block' : 'none'};">
            <label class="fw-bold mb-1 small text-muted">Select Partner</label>
            <select id="part-name" class="form-select mb-2 fw-bold border-secondary border-opacity-25">
                <option value="Salam" ${partName === 'Salam' ? 'selected' : ''}>Salam</option>
                <option value="Samad" ${partName === 'Samad' ? 'selected' : ''}>Samad</option>
                <option value="Jazeela" ${partName === 'Jazeela' ? 'selected' : ''}>Jazeela</option>
            </select>

            <label class="fw-bold mb-1 small text-muted">Weight in Grams (eg: 1200, 8500)</label>
            <div class="input-group mb-2">
                <input type="number" id="part-grams" class="form-control fw-bold border-secondary border-opacity-25 fs-5" value="${partGrams}" placeholder="0" oninput="calcPartnerTotal()">
                <span class="input-group-text fw-bold text-muted border-secondary border-opacity-25 bg-light">gm</span>
            </div>

            <div class="row g-2 mb-2">
                <div class="col-6">
                    <label class="fw-bold mb-1 small text-muted">Cost/Kg (₹)</label>
                    <input type="number" id="part-rate" class="form-control fw-bold border-secondary border-opacity-25" value="${partRate}" oninput="calcPartnerTotal()">
                </div>
                <div class="col-6">
                    <label class="fw-bold mb-1 small text-muted">Margin/Kg (₹)</label>
                    <input type="number" id="part-margin" class="form-control fw-bold text-success border-secondary border-opacity-25" value="${partMargin}" oninput="calcPartnerTotal()">
                </div>
            </div>
            <div class="text-muted text-end fw-bold" style="font-size:10px;">Selling Price per Kg = ₹<span id="part-sp">${Number(partRate) + Number(partMargin)}</span></div>
        </div>

        <div class="mt-3 p-3 bg-light rounded-4 border text-center shadow-sm">
            <div class="small text-muted fw-bold text-uppercase mb-1" style="letter-spacing:1px;">Total Amount to Pay</div>
            <div class="fs-1 fw-bolder text-dark">₹<span id="final-total">0</span></div>
            <div class="text-success small fw-bold mt-1 mb-3" id="profit-display">Profit: ₹0</div>
            
            <div class="text-start border-top pt-2">
                ${receiptUI}
                <label class="fw-bold mb-1 small text-primary"><i class="fas fa-upload"></i> ${o && o.receipt ? 'Replace Receipt' : 'Upload Receipt'} (Optional)</label>
                <input type="file" id="offline-proof" class="form-control form-control-sm border-secondary border-opacity-25" accept="image/*">
            </div>
        </div>
        ${deleteBtn}
    </div>
    `;

    if (!$('#swal-zindex-fix').length) {
        $('<style id="swal-zindex-fix">').html('.swal2-container { z-index: 99999 !important; }').appendTo('head');
    }

    Swal.fire({
        title: editOid ? '✏️ Update Sale' : '🍯 Direct Sales',
        html: html,
        showCancelButton: true,
        confirmButtonText: editOid ? '<i class="fas fa-save"></i> UPDATE SALE' : '<i class="fas fa-check-circle"></i> ADD TO ACCOUNTS',
        confirmButtonColor: editOid ? '#2563eb' : '#198754',
        didOpen: () => {
            if (saleOptions) {
                const item=document.getElementById('off-item'); item.replaceChildren();
                const familyKey=p=>JSON.stringify([p.name,p.variant,p.packGrams,p.packSize,p.size,p.colour,p.unit]);
                const current=saleOptions.products.find(p=>p.sku===o?.sku);
                for(const product of saleOptions.products.filter(p=>Number(p.units)===1)){
                    const option=new Option([product.name,product.variant,product.packGrams?product.packGrams+' g':product.packSize,product.size,product.colour].filter(Boolean).join(' · '),product.sku);
                    option.dataset.price=product.price;option.dataset.cost=product.cost;option.dataset.family=familyKey(product);
                    option.selected=Boolean(current&&familyKey(current)===familyKey(product));item.add(option);
                }
                const partners=document.getElementById('part-name');partners.replaceChildren();
                saleOptions.partners.forEach(name=>partners.add(new Option(name,name,false,name===partName)));
                document.getElementById('off-cost').readOnly=true;
                if(!o)updateOfflineFields();
                else if(o.Bulk_Grams!=null){document.getElementById('part-grams').value=o.Bulk_Grams;document.getElementById('part-rate').value=o.Bulk_Rate;document.getElementById('part-margin').value=o.Bulk_Margin;}
            }
            if (isPartner) calcPartnerTotal(); else calcOfflineTotal();
        },
        preConfirm: async () => {
            let type = document.querySelector('input[name="saleType"]:checked').value;
            let data = {};

            if (type === 'offline') {
                let itemName = document.getElementById('off-item').value;
                let price = parseInt(document.getElementById('off-price').value) || 0;
                let cost = parseInt(document.getElementById('off-cost').value) || 0;
                let qty = parseInt(document.getElementById('off-qty').value) || 1;
                if (itemName === 'Custom Item') itemName = 'Direct Item';

                data = {
                    type: 'Local Sale',
                    name: document.getElementById('off-name').value || 'Walk-in Customer',
                    desc: `${qty}x ${itemName} (₹${price}/ea)`,
                    quantity: qty,
                    total: price * qty,
                    baseCost: cost * qty
                };
            } else {
                let grams = parseFloat(document.getElementById('part-grams').value);
                if (!grams || grams <= 0) { Swal.showValidationMessage('Enter valid grams!'); return false; }
                let rate = parseFloat(document.getElementById('part-rate').value) || 0;
                let margin = parseFloat(document.getElementById('part-margin').value) || 0;

                let kg = grams / 1000;
                let base = Math.round(kg * rate);
                let tot = Math.round(kg * (rate + margin));

                data = {
                    type: 'Partner Bulk',
                    name: "Partner: " + document.getElementById('part-name').value,
                    desc: `${grams}gm Bulk Honey (₹${rate}+${margin}/kg)`,
                    quantity: 0,
                    total: tot,
                    baseCost: base
                };
            }

            if (saleOptions) {
                data.version=o?.version;
                if(type==='offline'){
                    const selected=document.getElementById('off-item').selectedOptions[0];
                    const familyKey=p=>JSON.stringify([p.name,p.variant,p.packGrams,p.packSize,p.size,p.colour,p.unit]);
                    const product=saleOptions.products.find(p=>familyKey(p)===selected?.dataset.family&&Number(p.units)===data.quantity);
                    if(!product){Swal.showValidationMessage('Select a configured product quantity.');return false;}
                    data.sku=product.sku;
                    data.desc=`${data.quantity}x ${selected.textContent}`;
                }else{
                    data.product=saleOptions.bulkProduct;
                    data.partner=document.getElementById('part-name').value;
                    data.grams=Number(document.getElementById('part-grams').value);
                    const rateValue=document.getElementById('part-rate').value, marginValue=document.getElementById('part-margin').value;
                    if(rateValue===''||marginValue===''){Swal.showValidationMessage('Enter the bulk cost and margin per kg.');return false;}
                    data.rate=Number(rateValue);data.margin=Number(marginValue);
                    if(!Number.isFinite(data.rate)||!Number.isFinite(data.margin)||data.rate<0||data.margin<0){Swal.showValidationMessage('Enter valid bulk rates.');return false;}
                    data.total=Math.round((Math.round(data.rate*100)+Math.round(data.margin*100))*data.grams/1000)/100;
                }
            }
            let fileInput = document.getElementById('offline-proof');
            let fileData = null;
            let fileName = null;

            if (fileInput && fileInput.files.length > 0) {
                Swal.showLoading();
                try {
                    let compressed = await compressImage(fileInput.files[0]);
                    fileData = compressed.data;
                    fileName = compressed.name;
                } catch (err) {
                    Swal.showValidationMessage('Image compression failed!');
                    return false;
                }
            }

            data.fileData = fileData;
            data.fileName = fileName;
            data.editOid = editOid;
            data.removeReceipt = document.getElementById('remove-receipt-flag') ? document.getElementById('remove-receipt-flag').value === 'true' : false;

            return data;
        }
    }).then((result) => {
        if (result.isConfirmed) {
            submitDirectSale(result.value);
        }
    });
}

// 🔥 2. UNIFIED CREATE & EDIT WINDOW FOR EXPENSES (With Clear Delete Indication)
window.showAddExpenseModal = function (editId = null) {
    let eObj = null;
    if (editId && dashboardData && dashboardData.monthTimeline) {
        eObj = dashboardData.monthTimeline.expense.find(x => x.id === editId);
    }

    let oldDate = eObj ? new Date(eObj.date) : new Date();
    let oldCat = eObj ? eObj.cat : 'Materials';
    let oldVendor = eObj ? eObj.vendor : '';
    let oldDesc = eObj ? eObj.desc : '';
    let oldAmount = eObj ? eObj.amount : '';
    let oldProof = eObj ? eObj.proof : '';

    let isMasterUser = (businessApi ? localStorage.getItem('kafakAdminRole') === 'master' : localStorage.getItem('kafakAdminUser') === 'master');
    let editSalaryOption = isMasterUser ? `<option value="Salary" ${oldCat === 'Salary' ? 'selected' : ''}>👤 Salary Payment</option>` : '';

    // 🔥 NEW: Clear Visual Indication for Expense Receipt Removal
    let receiptUI = '';
    if (oldProof && String(oldProof).trim() !== '') {
        receiptUI = `
            <div id="existing-exp-receipt-box" class="mb-2 p-2 bg-success bg-opacity-10 border border-success border-opacity-25 rounded d-flex justify-content-between align-items-center">
                <a href="${oldProof}" target="_blank" class="fw-bold text-success text-decoration-none" style="font-size:11px;"><i class="fas fa-image"></i> View Current Receipt</a>
                <button type="button" class="btn btn-sm btn-danger py-0 px-2 shadow-sm" onclick="$('#existing-exp-receipt-box').fadeOut(200, function(){$('#exp-receipt-removed-msg').fadeIn(200);}); $('#remove-exp-receipt-flag').val('true');"><i class="fas fa-trash"></i> Remove</button>
            </div>
            <div id="exp-receipt-removed-msg" class="mb-2 p-2 bg-danger bg-opacity-10 border border-danger border-opacity-25 rounded text-danger fw-bold shadow-sm" style="display:none; font-size:11px;">
                <i class="fas fa-exclamation-circle me-1"></i> Receipt marked for deletion! (Update to save)
            </div>
            <input type="hidden" id="remove-exp-receipt-flag" value="false">
        `;
    } else {
        receiptUI = `<input type="hidden" id="remove-exp-receipt-flag" value="false">`;
    }

    let deleteBtnHtml = (editId && isMasterUser) ? `<hr class="border-secondary border-opacity-25 mt-4"><button type="button" class="btn btn-outline-danger w-100 fw-bold shadow-sm py-2" style="border-radius:12px; font-size:13px;" onclick="deleteExpenseItem('${editId}')"><i class="fas fa-trash-alt"></i> DELETE EXPENSE</button>` : '';

    if (!$('#swal-zindex-fix').length) {
        $('<style id="swal-zindex-fix">').html('.swal2-container { z-index: 99999 !important; } .flatpickr-calendar { z-index: 100000 !important; }').appendTo('head');
    }

    Swal.fire({
        title: editId ? '✏️ Edit Expense' : 'Add New Expense 🧾',
        html: `
            <div style="text-align:left; font-size:14px;">
                <label class="fw-bold" style="color:#2563eb;">📅 Date & Time</label>
                <div class="input-group mb-2">
                    <span class="input-group-text bg-white text-primary border-end-0"><i class="fas fa-calendar-alt"></i></span>
                    <input type="text" id="exp-date" class="form-control bg-white border-start-0 fw-bold" placeholder="Select Date & Time..." readonly>
                </div>

                <label class="fw-bold mt-2">📂 Category</label>
                <select id="exp-category" class="form-select mb-2" onchange="togglePartnerSelect()">
                    <option value="Material Purchase" ${oldCat.includes('Material') ? 'selected' : ''}>Material Purchase</option>
                    <option value="Packaging Material" ${oldCat.includes('Packaging') ? 'selected' : ''}>Packaging Material</option>
                    <option value="Marketing/Ads" ${oldCat.includes('Ads') || oldCat.includes('Marketing') ? 'selected' : ''}>Marketing / Ads</option>
                    <option value="Transport/Fuel" ${oldCat.includes('Travel') || oldCat.includes('Transport') ? 'selected' : ''}>Transport / Fuel</option>
                    ${editSalaryOption}
                    <option value="Office Expense" ${oldCat === 'Office Expense' ? 'selected' : ''}>Office Expense</option>
                    <option value="Refund" ${oldCat === 'Refund' ? 'selected' : ''}>Refund</option>
                    <option value="Other" ${oldCat === 'Other' ? 'selected' : ''}>Other</option>
                </select>

                <div id="partner-section" style="display:${oldCat === 'Salary' ? 'block' : 'none'}; background:#f0f9ff; padding:10px; border-radius:8px; margin-bottom:10px; border:1px solid #bae6fd;">
                    <label class="fw-bold text-primary" style="font-size:11px;">SELECT PARTNER:</label>
                    <div id="partner-list" class="d-flex flex-column gap-2 mt-1"></div>
                </div>

                <label class="fw-bold">🏪 Vendor / Shop Name</label>
                <input type="text" id="exp-vendor" class="form-control mb-2" value="${oldVendor}" placeholder="Ex: Lulu Hypermarket">

                <label class="fw-bold">📝 Description</label>
                <textarea id="exp-desc" class="form-control mb-2" rows="2" placeholder="Details...">${oldDesc}</textarea>

                <label class="fw-bold">💰 Amount (₹)</label>
                <input type="number" id="exp-amount" class="form-control mb-2" value="${oldAmount}" placeholder="0.00">
                
                <div class="mt-3 p-3 bg-light rounded-4 border">
                    ${receiptUI}
                    <label class="fw-bold mb-1 small text-primary"><i class="fas fa-upload"></i> ${oldProof ? 'Replace Receipt' : 'Upload Proof'} (Optional)</label>
                    <input type="file" id="exp-proof" class="form-control form-control-sm border-secondary border-opacity-25" accept="image/*">
                </div>

                <button id="btn-save-exp" class="btn btn-primary w-100 mt-3 py-2 fw-bold shadow-sm" onclick="submitExpense(event, '${editId || ''}')" style="border-radius: 50px;">
                    <i class="fas fa-save"></i> ${editId ? 'UPDATE EXPENSE' : 'SAVE EXPENSE'}
                </button>
                ${deleteBtnHtml}
            </div>
        `,
        showConfirmButton: false,
        showCloseButton: true,
        didOpen: () => {
            window.mountExpensePurchase?.(businessApi,Swal.getHtmlContainer(),editId);
            if (typeof renderPartnerList === 'function') renderPartnerList();
            if (oldCat === 'Salary') setTimeout(() => { selectPartner(oldVendor); }, 500);

            // നിലവിലുള്ള സമയം കൃത്യമായി എടുക്കുന്നു
            let dateVal = new Date();

            if (editId && dashboardData && dashboardData.monthTimeline) {
                let item = dashboardData.monthTimeline.expense.find(x => x.id === editId);
                if (item && item.date) {
                    // എഡിറ്റ് ചെയ്യുമ്പോൾ മാത്രം പഴയ ഡേറ്റ് എടുക്കുന്നു
                    dateVal = new Date(item.date);
                }
            }

            // 🔥 SERVER FRIENDLY & UI FRIENDLY FLATPICKR
            flatpickr("#exp-date", {
                enableTime: true,
                dateFormat: "Y-m-d\\TH:i", // സെർവറിന് വേണ്ട യഥാർത്ഥ വാല്യൂ
                altInput: true,            // യൂസർക്ക് കാണാനുള്ള പ്രത്യേക ഫീൽഡ്
                altFormat: "d M Y, h:i K", // യൂസർക്ക് കാണാനുള്ള ഭംഗിയുള്ള ഫോർമാറ്റ് (eg: 13 Mar 2026, 11:24 AM)
                defaultDate: dateVal,
                time_24hr: false,          // AM/PM കാണിക്കാൻ
                disableMobile: true        // മൊബൈലിൽ നേറ്റീവ് പിക്കർ ഒഴിവാക്കാൻ
            });
        }
    });
}


// 🔥 3. UNIFIED SUBMIT EXPENSE (Handles Create & Update)
async function submitExpense(e, editId = null) {
    const root=e.target.closest('.swal2-html-container')||e.target.closest('form')||document.getElementById('expense-form');
    const field=id=>root.querySelector('#'+id);
    let purchase;try{purchase=root.readPurchase?.();}catch(err){e.preventDefault();showToast('warning',err.message);return;}
    if (businessApi && field('exp-category')?.value === 'Salary') { e.preventDefault(); document.querySelector('[data-batch-manager]')?.scrollIntoView({behavior:'smooth',block:'center'}); showToast('warning','Use Salary Payment in Batch salary and select the batch.'); return; }
    e.preventDefault();
    let btn = $(field('btn-save-exp'));
    let originalText = btn.html();
    btn.prop('disabled', true).html('<i class="fas fa-spinner fa-spin"></i> SAVING...');

    let fileInput = field('exp-proof');
    let fileData = null; let fileName = null;

    if (fileInput && fileInput.files.length > 0) {
        try {
            btn.html('<i class="fas fa-compress"></i> COMPRESSING...');
            let compressed = await compressImage(fileInput.files[0]);
            fileData = compressed.data; fileName = compressed.name;
        } catch (err) {
            alert("Image processing failed");
            btn.prop('disabled', false).html(originalText);
            return;
        }
    }

    let selectedD = field('exp-date').value || flatpickr.formatDate(new Date(), "Y-m-d");

    let formData = {
        orderId: root.querySelector('[name=refundOrderId]')?.value && field('exp-category').value === 'Refund' ? root.querySelector('[name=refundOrderId]').value : undefined,
        id: editId || ('EXP-' + Date.now()),
        date: selectedD,
        category: field('exp-category').value,
        vendor: field('exp-vendor').value,
        description: field('exp-desc').value,
        amount: field('exp-amount').value,
        purchase,
        fileData: fileData,
        fileName: fileName,
        editId: editId, // 🔥 അപ്ഡേറ്റ് ആണെന്ന് ബാക്കെൻഡ് തിരിച്ചറിയാൻ
        removeReceipt: field('remove-exp-receipt-flag') ? field('remove-exp-receipt-flag').value === 'true' : false
    };

    if (!navigator.onLine && !editId) {
        saveExpenseOffline(formData, selectedD);
        btn.prop('disabled', false).html(originalText);
        return;
    }

    let actionName = editId ? 'editExpense' : 'addExpense';

    adminServiceFetch(scriptURL, { method: 'POST', body: JSON.stringify({ action: actionName, data: formData }) })
        .then(res => res.json())
        .then(data => {
            if (data.result === 'success') {
                Swal.fire({ icon: 'success', title: 'Saved!', toast: true, position: 'top', showConfirmButton: false, timer: 1500 });
                if (editId) {
                    setTimeout(() => { location.reload(); }, 1500);
                } else {
                    resetExpenseForm(selectedD);
                    root.dispatchEvent(new Event('purchase-saved'));
                    if (formData.orderId && formData.category === 'Refund') {
                        const order = allOrders.find(item => item.orderid === formData.orderId);
                        if (order) order.Status = 'Refunded';
                        if (typeof filterOrders === 'function') filterOrders(false);
                        dashboardData = null;
                    }
                }
            } else {
                if (!editId) saveExpenseOffline(formData, selectedD);
            }
        })
        .catch(err => {
            if (!editId) saveExpenseOffline(formData, selectedD);
        })
        .finally(() => btn.prop('disabled', false).html(originalText));
}

// 🔥 4. UPDATE DAY BOOK TO CALL UNIFIED MODALS (With DDelivery Fix & Dynamic Filter)
window.renderDayBookTable = function () {
    if (!dashboardData || !dashboardData.monthTimeline) return;

    let isMasterUser = (businessApi ? localStorage.getItem('kafakAdminRole') === 'master' : localStorage.getItem('kafakAdminUser') === 'master');

    let mY = selectedDate.getFullYear();
    let mM = selectedDate.getMonth();
    let monthName = selectedDate.toLocaleString('en-US', { month: 'long', year: 'numeric' });
    let currentDate = new Date();
    let isCurrentMonth = (mY === currentDate.getFullYear() && mM === currentDate.getMonth());

    let viewMode = $('#daybook-view-mode').length > 0 ? $('#daybook-view-mode').val() : 'accounting';
    let courierMode = $('#courier-charge-mode').length > 0 ? $('#courier-charge-mode').val() : 'actual';

    let dailyData = {};
    const initDate = (dStr) => { if (!dailyData[dStr]) dailyData[dStr] = { income: { orders: [], totalAmount: 0, totalBottles: 0 }, courier: { items: [], totalAmount: 0 }, expenses: [] }; };

    (businessApi ? dashboardData.monthOrders || [] : allOrders).forEach(o => {
        let status = String(o.Status || o.status || 'Pending').trim();
        if (['Pending', 'Sent', 'Archive', 'Refunded'].includes(status)) return;

        // 🔥 PRODUCT FILTER FIX FOR DAY BOOK
        let productType = (o.product || o.Product || defaultProductName()).trim();
        if (typeof window.activeProducts !== 'undefined' && !window.activeProducts.has(productType)) return;

        let qty = parseInt(o.quantity) || 0;
        let pDate = parseOrderDate(o.paidDate || o.timestamp);

        // 🔥 Direct Delivery Check for Day Book
        let isDirect = false;
        if (o.adminMeta && o.adminMeta.includes('DDelivery')) {
            let match = o.adminMeta.match(/DDelivery([a-zA-Z]+)_(\d+)/);
            if (match) isDirect = true;
        }

        let totalCourier = 0;
        let actualCourier = 0;

        // ഡയറക്ട് ഡെലിവറി അല്ലെങ്കിൽ മാത്രം കൊറിയർ ചാർജ് കാൽക്കുലേറ്റ് ചെയ്യുന്നു
        if (!isDirect) {
            totalCourier = Number(o.Courier_Charge) || 0;
            if (!businessApi && (isNaN(totalCourier) || totalCourier <= 0)) totalCourier = getCourierRate(o.state, o.provider || o.Courier_Provider, qty);
            actualCourier = Number(o.actualCourierCost) || Number(o.Actual_Courier_Cost) || 0;
            if (!businessApi && (isNaN(actualCourier) || actualCourier <= 0)) actualCourier = totalCourier > 20 ? totalCourier - 20 : totalCourier;
        }

        let applyCourierCost = (courierMode === 'actual') ? actualCourier : totalCourier;
        let saleType = (o.house === 'Local Sale' || o.house === 'Partner Bulk') ? o.house : 'Online';

        if (pDate.getFullYear() === mY && pDate.getMonth() === mM) {
            let dStr = flatpickr.formatDate(pDate, "Y-m-d");
            initDate(dStr);

            let amt = Number(o.grandTotal) || Number(o.Grand_Total) || 0;
            if (!businessApi && (isNaN(amt) || amt <= 0)) {
                let pInfo = calculatePriceInfo(o, qty, o.state, o.provider || o.Courier_Provider);
                amt = parseInt(pInfo.total.replace(/[^0-9]/g, '')) || 0;
            }

            // ഡയറക്ട് ഡെലിവറി വരുമാനം കമ്പനിക്ക് കിട്ടുന്ന ₹650 ആയി ഫിക്സ് ചെയ്യുന്നു
            if (isDirect) {
                let standardPrice = (typeof courierRates !== 'undefined' && courierRates.prices && courierRates.prices[qty]) ? Number(courierRates.prices[qty]) : (qty * 650);
                amt = businessApi ? Number(o.Product_Amount) : standardPrice;
            }

            dailyData[dStr].income.orders.push({ qty: qty, amt: amt, type: saleType, name: o.name, oid: o.orderid, receipt: o.receipt, msg: o.message });
            dailyData[dStr].income.totalAmount += amt;
            dailyData[dStr].income.totalBottles += qty;

            if (viewMode === 'profit' && applyCourierCost > 0 && saleType === 'Online') {
                dailyData[dStr].courier.items.push({
                    oid: o.orderid,
                    name: o.name || o.Name,
                    place: String(o.place || o.Place || '').substring(0, 15),
                    phone: String(o.phone || o.Phone || '').replace(/[^0-9]/g, '').slice(-10),
                    qty: qty,
                    state: String(o.state || o.State || 'KERALA').toUpperCase().trim(),
                    provider: o.provider || o.Courier_Provider || 'N/A',
                    charge: applyCourierCost
                });
                dailyData[dStr].courier.totalAmount += applyCourierCost;
            }
        }

        if (viewMode === 'accounting' && status !== 'Paid') {
            let dDate = parseOrderDate(o['Dispatched Date'] || o.timestamp);
            if (dDate.getFullYear() === mY && dDate.getMonth() === mM && saleType === 'Online') {
                let dStr = flatpickr.formatDate(dDate, "Y-m-d");
                initDate(dStr);
                if (applyCourierCost > 0) {
                    dailyData[dStr].courier.items.push({
                        oid: o.orderid,
                        name: o.name || o.Name,
                        place: String(o.place || o.Place || '').substring(0, 15),
                        phone: String(o.phone || o.Phone || '').replace(/[^0-9]/g, '').slice(-10),
                        qty: qty,
                        state: String(o.state || o.State || 'KERALA').toUpperCase().trim(),
                        provider: o.provider || o.Courier_Provider || 'N/A',
                        charge: applyCourierCost
                    });
                    dailyData[dStr].courier.totalAmount += applyCourierCost;
                }
            }
        }
    });

    if (dashboardData.monthTimeline.expense) {
        dashboardData.monthTimeline.expense.forEach(e => {
            if (e.isCourier) return;
            let dDate = new Date(e.date);
            if (dDate.getFullYear() === mY && dDate.getMonth() === mM) {
                let dStr = flatpickr.formatDate(dDate, "Y-m-d");
                initDate(dStr);
                dailyData[dStr].expenses.push(e);
            }
        });
    }

    window.dayBookData = dailyData;
    let sortedDates = Object.keys(dailyData).sort((a, b) => new Date(b) - new Date(a));
    let grandIncome = 0, grandCourier = 0, grandExpense = 0;

    if ($('#daybook-container').length === 0) $('<div id="daybook-container" class="mt-4 mb-4 pb-4"></div>').insertAfter('#tx-details-area');
    let nextMonthBtnHtml = !isCurrentMonth ? `<button class="btn btn-sm btn-dark rounded-pill fw-bold ms-2 shadow-sm" style="font-size:9px; padding: 5px 12px;" onclick="loadNextMonthDayBook()">NEXT MTH <i class="fas fa-chevron-right ms-1"></i></button>` : '';

    let html = `
    <div class="bg-white p-3 rounded-4 shadow-sm border border-secondary border-opacity-25 mt-4 mb-5">
        <div class="d-flex justify-content-between align-items-center mb-3 border-bottom pb-2">
            <h6 class="fw-bold text-dark m-0" style="font-size:13px; letter-spacing:0.5px;"><i class="fas fa-book-open text-primary me-2"></i> DAY BOOK</h6>
            <div class="d-flex align-items-center">
                <span class="badge bg-primary bg-opacity-10 text-primary border border-primary border-opacity-25 me-2" style="font-size:11px;">${monthName.toUpperCase()}</span>
                <button class="btn btn-sm btn-outline-dark rounded-pill fw-bold" style="font-size:9px; padding: 5px 12px;" onclick="loadPreviousMonthDayBook()"><i class="fas fa-chevron-left me-1"></i> PREV</button>
                ${nextMonthBtnHtml}
            </div>
        </div>
        <div class="d-flex flex-wrap justify-content-center mb-3 gap-2">
            <select id="daybook-view-mode" class="form-select form-select-sm w-auto fw-bold text-secondary border-secondary shadow-sm" style="font-size:11px; border-radius:8px;" onchange="renderDayBookTable()">
                <option value="accounting" ${viewMode === 'accounting' ? 'selected' : ''}>📊 Accounting View</option>
                <option value="profit" ${viewMode === 'profit' ? 'selected' : ''}>💸 Daily Profit View</option>
            </select>
            <select id="courier-charge-mode" class="form-select form-select-sm w-auto fw-bold text-secondary border-secondary shadow-sm" style="font-size:11px; border-radius:8px;" onchange="renderDayBookTable()">
                <option value="actual" ${courierMode === 'actual' ? 'selected' : ''}>🚚 Courier Charge Only (Default)</option>
                <option value="total" ${courierMode === 'total' ? 'selected' : ''}>🚚 Courier Charge + Margin</option>
            </select>
        </div>
        <div>`;

    sortedDates.forEach(dateStr => {
        let data = dailyData[dateStr];
        let displayDate = KafakDates.format(KafakDates.parse(dateStr),true);

        let dayHtml = `<div class="mb-3 bg-light border border-secondary border-opacity-25 rounded-3 overflow-hidden shadow-sm">
    <div class="fw-bold text-dark border-bottom px-2 py-2 d-flex align-items-center justify-content-between" style="font-size:11px; background:#e2e8f0;">
        <div><i class="far fa-calendar-alt me-1 text-muted"></i> ${displayDate}</div>
        <button onclick="showDayDetails('${dateStr}')" class="btn btn-outline-primary btn-sm py-0 px-2 rounded-pill fw-bold shadow-sm bg-white" style="font-size:9px; letter-spacing:0.5px;">DETAILS <i class="fas fa-chevron-right ms-1" style="font-size:8px;"></i></button>
    </div>
<div class="p-2 bg-white">`;
        let hasData = false;

        if (data.income.orders.length > 0) {
            hasData = true;
            grandIncome += data.income.totalAmount;
            let normalGroups = {}, offlineGroups = [], partnerGroups = [];

            data.income.orders.forEach(o => {
                if (o.type === 'Local Sale') offlineGroups.push(o);
                else if (o.type === 'Partner Bulk') partnerGroups.push(o);
                else {
                    let q = parseInt(o.qty) || 1;
                    if (!normalGroups[q]) normalGroups[q] = { totalAmt: 0, count: 0 };
                    normalGroups[q].totalAmt += o.amt;
                    normalGroups[q].count++;
                }
            });

            let bdParts = [];
            Object.keys(normalGroups).sort((a, b) => a - b).forEach(q => {
                bdParts.push(`₹${normalGroups[q].totalAmt.toLocaleString()}(<span class="text-dark fw-bold">${normalGroups[q].count}x${q}</span><i class="fas fa-wine-bottle ms-1 text-muted" style="font-size:9px;"></i>)`);
            });

            let breakdownText = bdParts.join(' <span class="text-muted mx-1">+</span> ');

            dayHtml += `
            <div class="d-flex justify-content-between align-items-start mb-2 pb-2 ${offlineGroups.length === 0 && partnerGroups.length === 0 ? 'border-bottom border-dashed border-secondary border-opacity-10' : ''}">
                <div>
                    <div class="fw-bold text-success" style="font-size:12px;">
                        <i class="fas fa-arrow-down me-1"></i> ${data.income.orders.length} Sale(s), <span class="badge bg-success bg-opacity-10 text-success border border-success border-opacity-25 ms-1">${data.income.totalBottles} <i class="fas fa-wine-bottle"></i></span>
                    </div>
                    <div class="text-secondary mt-1" style="font-size:10px; line-height:1.5;">-- Online: (${breakdownText || '0'})</div>
                </div>
                <div class="fw-bold text-success fs-6">₹${data.income.totalAmount.toLocaleString()}</div>
            </div>`;

            if (offlineGroups.length > 0) {
                offlineGroups.forEach(o => {
                    let custName = o.name || 'Walk-in Customer';
                    dayHtml += `
                    <div class="d-flex justify-content-between align-items-center mb-2 ms-3 p-2 bg-light rounded border border-primary border-opacity-25">
                        <div class="d-flex flex-column">
                            <span class="text-primary fw-bold" style="font-size:11.5px;"><i class="fas fa-store me-1"></i> ₹${o.amt} (<span class="text-dark">${o.qty}</span><i class="fas fa-wine-bottle ms-1 text-muted" style="font-size:10px;"></i>)</span>
                            <span class="text-muted mt-1" style="font-size:9.5px; font-weight:600;"><i class="fas fa-user-circle me-1"></i>${custName}</span>
                        </div>
                        <button class="btn btn-sm btn-outline-primary py-1 px-3 shadow-sm" style="font-size:10px; border-radius:6px; font-weight:800;" onclick="showOfflineSaleModal('${o.oid}')"><i class="fas fa-edit me-1"></i> Edit</button>
                    </div>`;
                });
            }
            if (partnerGroups.length > 0) {
                partnerGroups.forEach(p => {
                    let pName = String(p.name).replace('Partner:', '').trim();
                    let descText = String(p.msg || '').split('(')[0].trim() || 'Bulk Sale';
                    dayHtml += `
                    <div class="d-flex justify-content-between align-items-center mb-2 ms-3 p-2 bg-light rounded border border-warning border-opacity-50">
                        <div class="d-flex flex-column">
                            <span class="text-dark fw-bold" style="font-size:11.5px;"><i class="fas fa-handshake text-warning me-1"></i> ${pName} <span class="ms-1 text-success">₹${p.amt}</span></span>
                            <span class="text-muted mt-1" style="font-size:9px; font-weight:600;"><i class="fas fa-info-circle me-1"></i>${descText}</span>
                        </div>
                        <button class="btn btn-sm btn-outline-dark py-1 px-3 shadow-sm" style="font-size:10px; border-radius:6px; font-weight:800;" onclick="showOfflineSaleModal('${p.oid}')"><i class="fas fa-edit text-warning me-1"></i> Edit</button>
                    </div>`;
                });
            }
            if (offlineGroups.length > 0 || partnerGroups.length > 0) dayHtml += `<div class="border-bottom border-dashed border-secondary border-opacity-10 mb-2 mt-2"></div>`;
        }

        if (data.courier.items.length > 0) {
            hasData = true;
            grandCourier += data.courier.totalAmount;
            dayHtml += `<div class="d-flex justify-content-between align-items-start mb-2 pb-2 border-bottom border-dashed border-secondary border-opacity-10">
                <div class="d-flex align-items-center">
                    <div class="fw-bold text-danger" style="font-size:12px;"><i class="fas fa-truck me-1"></i> Courier Charge</div>
                    <button class="btn btn-sm btn-light border py-0 px-2 ms-2 rounded-pill shadow-sm text-secondary" style="font-size:9px;" onclick="showCourierBreakdown('${dateStr}')"><i class="fas fa-info"></i> Info</button>
                </div>
                <div class="fw-bold text-danger fs-6">₹${data.courier.totalAmount.toLocaleString()}</div>
            </div>`;
        }

        if (data.expenses.length > 0) {
            hasData = true;
            data.expenses.forEach(e => {
                grandExpense += e.amount;
                let proofHtml = e.proof && String(e.proof).trim() !== "" ? `<a href="${e.proof}" target="_blank" class="btn btn-sm btn-light border py-0 px-1 ms-1 shadow-sm" style="font-size:9px; border-radius:4px;"><i class="fas fa-image text-primary"></i></a>` : '';
                let editHtml = (e.id && isMasterUser) ? `<button onclick="showAddExpenseModal('${e.id}')" class="btn btn-sm btn-outline-primary py-0 px-1 ms-2" style="font-size:8px; border-radius:4px;"><i class="fas fa-edit"></i> Edit</button>` : '';
                let title = e.cat || 'Expense';
                let subText = e.vendor ? `<span class="fw-bold text-dark">${e.vendor}</span>` : e.desc;
                if (e.vendor && e.desc) subText = `<span class="fw-bold text-dark">${e.vendor}</span>, ${e.desc}`;

                dayHtml += `
                <div class="d-flex justify-content-between align-items-start mb-2 pb-2 border-bottom border-dashed border-secondary border-opacity-10 last-border-none">
                    <div>
                        <div class="fw-bold text-danger" style="font-size:12px;"><i class="fas fa-receipt me-1"></i> ${title} ${proofHtml}</div>
                        <div class="text-secondary mt-1" style="font-size:10px;">-- ${subText} ${editHtml}</div>
                    </div>
                    <div class="fw-bold text-danger fs-6">-₹${e.amount.toLocaleString()}</div>
                </div>`;
            });
        }

        dayHtml += `</div></div>`;
        dayHtml = dayHtml.replace(/border-bottom border-dashed border-secondary border-opacity-10 last-border-none/g, '');
        if (hasData) html += dayHtml;
    });

    html += `</div>
        <div class="mt-2 pt-3" style="border-top: 2px dashed #cbd5e1;">
            <div class="d-flex justify-content-between px-2 mb-2" style="font-size:12px; font-weight:700;"><span class="text-muted"><i class="fas fa-plus-circle text-success me-1"></i> Total Income:</span><span class="text-success fw-bold fs-6">₹${grandIncome.toLocaleString()}</span></div>
            <div class="d-flex justify-content-between px-2 mb-2" style="font-size:12px; font-weight:700;"><span class="text-muted"><i class="fas fa-minus-circle text-danger me-1"></i> Total Courier:</span><span class="text-danger fw-bold">₹${grandCourier.toLocaleString()}</span></div>
            <div class="d-flex justify-content-between px-2 mb-3" style="font-size:12px; font-weight:700;"><span class="text-muted"><i class="fas fa-minus-circle text-danger me-1"></i> Other Expenses:</span><span class="text-danger fw-bold">₹${grandExpense.toLocaleString()}</span></div>
            <div class="d-flex justify-content-between align-items-center px-3 py-3 rounded-4 shadow-sm" style="background:#f8fafc; border: 1px solid #e2e8f0;">
                <span class="text-dark" style="font-size:12px; font-weight:800; letter-spacing:1px;">NET FLOW (AS PER VIEW):</span>
                <span class="${grandIncome - grandCourier - grandExpense >= 0 ? 'text-success' : 'text-danger'} fw-bold" style="font-size:18px;">₹${Math.abs(grandIncome - grandCourier - grandExpense).toLocaleString()}</span>
            </div>
        </div>
    </div>`;

    $('#daybook-container').html(html);
}


// 🔥 SHOW DAILY ACTIVITIES TABLE (Updated with Direct Delivery Info)
window.showDayDetails = function (dateStr) {
    let dailyOrders = [];
    let dailyExpenses = [];

    // 1. ആ ദിവസത്തെ ചിലവുകൾ
    if (dashboardData && dashboardData.monthTimeline && dashboardData.monthTimeline.expense) {
        dashboardData.monthTimeline.expense.forEach(e => {
            if (e.isCourier) return;
            let eDate = new Date(e.date);
            if (window.formatDateSimple(eDate, "Y-m-d") === dateStr) {
                dailyExpenses.push(e);
            }
        });
    }

    // 2. ആ ദിവസത്തെ ഓർഡറുകൾ എടുക്കുന്നു
    (businessApi ? dashboardData.monthOrders || [] : allOrders).forEach(o => {
        let status = o.Status || 'Pending';
        if (status === 'Pending' || status === 'Sent' || status === 'Archive' || status === 'Refunded') return;

        let pDate = parseOrderDate(o.paidDate || o['Paid Date'] || o.timestamp || o.Date, o.orderid);
        let pStr = !isNaN(pDate.getTime()) ? window.formatDateSimple(pDate, "Y-m-d") : null;

        let dDate = parseOrderDate(o['Dispatched Date'], o.orderid);
        let dStr = !isNaN(dDate.getTime()) ? window.formatDateSimple(dDate, "Y-m-d") : null;

        if (pStr === dateStr || dStr === dateStr) {
            dailyOrders.push(o);
        }
    });

    if (dailyOrders.length === 0 && dailyExpenses.length === 0) {
        Swal.fire({ title: "No Data", text: "No activities found for this date.", icon: "info", customClass: { container: 'high-z-index' } });
        return;
    }

    let rows = "";
    let stats = { status: {}, qty: {}, state: {}, courier: {} };

    dailyOrders.forEach(o => {
        let currentStatus = String(o.Status || 'Pending').toUpperCase();
        let qty = parseInt(o.quantity) || parseInt(o.Quantity) || 1;

        let isDirect = false;
        let directName = "";
        let directAmt = 0;

        // 🔥 Direct Delivery ഡാറ്റ എടുക്കുന്നു
        if (o.adminMeta && o.adminMeta.includes('DDelivery')) {
            let match = o.adminMeta.match(/DDelivery([a-zA-Z]+)_(\d+)/);
            if (match) {
                isDirect = true;
                directName = match[1];
                directAmt = parseInt(match[2]) || 0;
            }
        }

        // Amount (Bottle Price)
        let amt = parseInt(o.grandTotal) || parseInt(o.Grand_Total) || 0;
        if (isNaN(amt) || amt <= 0) {
            if (isDirect) {
                let standardPrice = (typeof courierRates !== 'undefined' && courierRates.prices && courierRates.prices[qty]) ? Number(courierRates.prices[qty]) : (qty * 650);
                amt = standardPrice;
            } else {
                amt = qty * 650;
            }
        }

        let state = String(o.state || o.State || 'KERALA').toUpperCase().trim();
        let courier = String(o.courier || o.Courier_Provider || o.provider || '').toUpperCase().trim();

        // 🔥 FIX: Day book-lum hardcode ozhivakki sheet-il ninnum edukkunnu
        if (!courier || courier === 'UNDEFINED' || courier === 'N/A' || courier === 'COURIER') {
            courier = getDefaultCourierForState(state);
        }

        stats.status[currentStatus] = (stats.status[currentStatus] || 0) + 1;

        if (!stats.qty[qty]) stats.qty[qty] = { count: 0, total: 0 };
        stats.qty[qty].count += 1;
        stats.qty[qty].total += amt;

        stats.state[state] = (stats.state[state] || 0) + 1;
        stats.courier[courier] = (stats.courier[courier] || 0) + 1;

        let badgeClass = "bg-secondary";
        if (currentStatus === 'PAID') badgeClass = "bg-warning text-dark";
        else if (currentStatus === 'DISPATCHED') badgeClass = "bg-primary";
        else if (currentStatus === 'DELIVERED' || currentStatus === 'COMPLETED') badgeClass = "bg-success";

        let statusBadge = `<span class="badge ${badgeClass}" style="font-size:9px; letter-spacing:0.5px;">${currentStatus}</span>`;

        // 🔥 Courier / Direct Display Logic
        let courierDisplay = "";
        if (isDirect) {
            // Direct Delivery ആണെങ്കിൽ പേരും തുകയും കാണിക്കുന്നു
            courierDisplay = `<div class="text-danger mt-1" style="font-size:9px; font-weight:800;">Direct ${directAmt}rs by ${directName}</div>`;
        } else {
            // സാധാരണ കൊറിയർ ആണെങ്കിൽ പഴയതുപോലെ കാണിക്കുന്നു
            let cCost = parseFloat(o.Actual_Courier_Cost) || parseFloat(o.actualCourierCost) || parseFloat(o.Courier_Charge) || parseFloat(o.courierCost) || 0;
            if (cCost <= 0) {
                let tCost = getCourierRate(o.state, o.provider || o.Courier_Provider, qty);
                cCost = tCost > 20 ? tCost - 20 : tCost;
            }
            if (['DISPATCHED', 'DELIVERED', 'COMPLETED', 'ARCHIVE'].includes(currentStatus) || o['Tracking ID'] || o.tracking) {
                if (cCost > 0) {
                    courierDisplay = `<div class="text-danger mt-1" style="font-size:9px; font-weight:800;"><i class="fas fa-truck"></i> ₹${cCost}</div>`;
                }
            }
        }

        let place = (o.place || o.Place || '').substring(0, 15);
        let phoneNum = String(o.phone || o.Phone || '').replace(/[^0-9]/g, '').slice(-10);

        let placeParts = [];
        if (place) placeParts.push(place);
        if (state) placeParts.push(state);
        if (phoneNum) placeParts.push(phoneNum);
        let placePhoneText = placeParts.join(', ');

        rows += `
            <tr class="day-order-row align-middle" data-status="${currentStatus}" data-qty="${qty}" data-state="${state}" data-courier="${courier}" style="font-size:11px;">
                <td onclick="goToOrderInPage('${o.orderid}')" style="cursor:pointer; max-width: 160px;">
                    <div class="fw-bold text-dark" style="line-height:1.3;">${o.name || o.Name}</div>
                    <div class="text-muted mt-1" style="font-size:9px;">${placePhoneText}</div>
                    <div class="text-primary mt-1" style="font-size:9px; font-weight:700;">${o.orderid}</div>
                </td>
                <td class="text-center fw-bold">${qty}</td>
                <td class="text-center">${statusBadge}${courierDisplay}</td>
                <td class="text-end fw-bold text-success">₹${amt}</td>
            </tr>
        `;
    });

    // Expenses
    dailyExpenses.forEach(e => {
        rows += `
            <tr class="day-expense-row align-middle" style="font-size:11px; background-color: #fff5f5;">
                <td style="max-width: 160px;">
                    <div class="fw-bold text-danger" style="line-height:1.3;">EXPENSE: ${e.category || 'Other'}</div>
                    <div class="text-muted mt-1" style="font-size:9px; line-height:1.3;">${e.desc}</div>
                </td>
                <td class="text-center">-</td>
                <td class="text-center"><span class="badge bg-danger" style="font-size:9px;">EXPENSE</span></td>
                <td class="text-end fw-bold text-danger">-₹${e.amount}</td>
            </tr>
        `;
    });

    let displayDate = KafakDates.format(KafakDates.parse(dateStr),true);

    // 1. Status Dropdown
    let optStatus = `<option value="all">All Status (${dailyOrders.length})</option>`;
    Object.keys(stats.status).forEach(k => { optStatus += `<option value="${k}">${k} (${stats.status[k]})</option>`; });

    if (dailyExpenses.length > 0) {
        optStatus += `<option value="EXPENSE">EXPENSE (${dailyExpenses.length})</option>`;
    }

    // 2. Qty / Amount Dropdown
    let totalAmtAll = Object.values(stats.qty).reduce((sum, item) => sum + item.total, 0);
    let optQty = `<option value="all">Total (${dailyOrders.length}) [₹${totalAmtAll.toLocaleString()}]</option>`;
    Object.keys(stats.qty).sort((a, b) => a - b).forEach(k => {
        optQty += `<option value="${k}">₹${stats.qty[k].total.toLocaleString()} (${stats.qty[k].count}x${k})</option>`;
    });

    // 3. State Dropdown
    let optState = `<option value="all">All State (${dailyOrders.length})</option>`;
    Object.keys(stats.state).forEach(k => { optState += `<option value="${k}">${k} (${stats.state[k]})</option>`; });

    // 4. Courier Dropdown
    let optCourier = `<option value="all">All Courier (${dailyOrders.length})</option>`;
    Object.keys(stats.courier).forEach(k => { optCourier += `<option value="${k}">${k} (${stats.courier[k]})</option>`; });

    let filterHtml = `
        <div class="row g-2 mb-3 pb-2 border-bottom">
            <div class="col-6">
                <select id="flt-status" class="form-select form-select-sm text-secondary bg-light" style="font-size:11px; font-weight:700;" onchange="applyDayFilters()">
                    ${optStatus}
                </select>
            </div>
            <div class="col-6">
                <select id="flt-qty" class="form-select form-select-sm text-secondary bg-light" style="font-size:11px; font-weight:700;" onchange="applyDayFilters()">
                    ${optQty}
                </select>
            </div>
            <div class="col-6">
                <select id="flt-state" class="form-select form-select-sm text-secondary bg-light" style="font-size:11px; font-weight:700;" onchange="applyDayFilters()">
                    ${optState}
                </select>
            </div>
            <div class="col-6">
                <select id="flt-courier" class="form-select form-select-sm text-secondary bg-light" style="font-size:11px; font-weight:700;" onchange="applyDayFilters()">
                    ${optCourier}
                </select>
            </div>
        </div>
    `;

    let html = `
        <div class="text-start">
            <div style="font-size:15px; font-weight:800; color:#1e293b; margin-bottom:12px;">
                <i class="fas fa-calendar-day me-2 text-primary"></i> ${displayDate}
            </div>
            ${filterHtml}
            <div class="table-responsive" style="max-height:55vh; overflow-y:auto; border-radius:10px; border:1px solid #dee2e6;">
                <table class="table table-sm table-hover align-middle mb-0">
                    <thead class="bg-light sticky-top" style="font-size:10px; text-transform:uppercase; letter-spacing:0.5px; z-index:1;">
                        <tr>
                            <th class="ps-2">Customer / Details</th>
                            <th class="text-center">Qty</th>
                            <th class="text-center">Status</th>
                            <th class="text-end pe-2">Amount</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${rows}
                        <tr id="day-no-match" style="display:none;"><td colspan="5" class="text-center text-muted py-3">No orders match these filters</td></tr>
                    </tbody>
                </table>
            </div>
        </div>
    `;

    Swal.fire({
        html: html,
        width: '98%',
        padding: '0.8em 0.5em',
        showConfirmButton: false,
        showCloseButton: true,
        customClass: { popup: 'rounded-4 ios-popup' },
        didOpen: () => {
            $('.swal2-container').css('z-index', '999999');
            $('.swal2-close').css({ 'margin-top': '-5px', 'margin-right': '-5px' });
        }
    });
};

// 🔥 FILTER LOGIC (Dynamic Multi-Filter)
window.applyDayFilters = function () {
    let fStatus = $('#flt-status').val();
    let fQty = $('#flt-qty').val();
    let fState = $('#flt-state').val();
    let fCourier = $('#flt-courier').val();

    let visibleCount = 0;

    // 🔥 Expense തിരഞ്ഞെടുത്താൽ ബാക്കി ഓർഡറുകൾ ഹൈഡ് ആവാൻ
    if (fStatus === 'EXPENSE') {
        $('.day-order-row').hide();
        $('.day-expense-row').show();

        if ($('.day-expense-row:visible').length === 0) $('#day-no-match').show();
        else $('#day-no-match').hide();
        return;
    }

    $('.day-order-row').each(function () {
        let match = true;
        if (fStatus !== 'all' && fStatus !== 'EXPENSE' && $(this).data('status') !== fStatus) match = false;
        if (fQty !== 'all' && String($(this).data('qty')) !== String(fQty)) match = false;
        if (fState !== 'all' && $(this).data('state') !== fState) match = false;
        if (fCourier !== 'all' && $(this).data('courier') !== fCourier) match = false;

        if (match) {
            $(this).show();
            visibleCount++;
        } else {
            $(this).hide();
        }
    });

    if (fStatus === 'all' && fQty === 'all' && fState === 'all' && fCourier === 'all') {
        $('.day-expense-row').show();
    } else {
        $('.day-expense-row').hide();
    }

    if (visibleCount === 0 && $('.day-expense-row:visible').length === 0) {
        $('#day-no-match').show();
    } else {
        $('#day-no-match').hide();
    }
};

// 🔥 Fix 2: NO-REFRESH NAVIGATION (Continuity നഷ്ടപ്പെടാതിരിക്കാൻ)
window.goToOrderInPage = function (oid) {
    Swal.close(); // ടേബിൾ ക്ലോസ് ചെയ്യുന്നു
    setTimeout(() => {
        // നിലവിലുള്ള സെർച്ച് ബോക്സിൽ ഓർഡർ ഐഡി ഫിൽ ചെയ്ത് ഓട്ടോമാറ്റിക് സെർച്ച് ചെയ്യുന്നു (റീലോഡ് ഇല്ല!)
        let searchInput = $('#searchInput, input[type="search"], #searchOrder').first();
        if (searchInput.length) {
            searchInput.val(oid).trigger('input').trigger('keyup');
            window.scrollTo({ top: 0, behavior: 'smooth' }); // സ്ക്രീൻ മുകളിലേക്ക് കൊണ്ടുപോകുന്നു
        } else {
            // സെർച്ച് ബോക്സ് കിട്ടിയില്ലെങ്കിൽ മാത്രം റീലോഡ് ചെയ്യുന്നു
            window.location.href = "admin.html?search=" + oid;
        }
    }, 300);
};


// 🔥 SHOW COURIER BREAKDOWN TABLE (Details View Design with Qty & Left Alignment)
window.showCourierBreakdown = function (dateStr) {
    let data = window.dayBookData[dateStr];
    if (!data || !data.courier || data.courier.items.length === 0) return;

    let displayDate = KafakDates.format(KafakDates.parse(dateStr),true);

    let rows = data.courier.items.map(c => {
        // Place, State, Phone നമ്പർ എന്നിവ കോമയിട്ട് ചേർക്കുന്നു
        let placeParts = [];
        if (c.place) placeParts.push(c.place);
        if (c.state) placeParts.push(c.state);
        if (c.phone) placeParts.push(c.phone);
        let placePhoneText = placeParts.join(', ');

        return `
        <tr style="font-size:11px;" class="align-middle">
            <td onclick="goToOrderInPage('${c.oid}')" style="cursor:pointer; max-width: 160px;" class="text-start">
                <div class="fw-bold text-dark" style="line-height:1.3;">${c.name}</div>
                <div class="text-muted mt-1" style="font-size:9px;">${placePhoneText}</div>
                <div class="text-primary mt-1" style="font-size:9px; font-weight:700;">${c.oid}</div>
            </td>
            <td class="text-center fw-bold">${c.qty}</td>
            <td class="text-center"><span class="badge bg-light text-dark border border-secondary border-opacity-25" style="font-size:8px;">${c.provider}</span></td>
            <td class="text-end fw-bold text-danger">₹${c.charge}</td>
        </tr>`;
    }).join('');

    let html = `
        <div class="table-responsive" style="max-height:55vh; overflow-y:auto; border-radius:10px; border:1px solid #dee2e6;">
            <table class="table table-sm table-hover align-middle mb-0">
                <thead class="bg-light sticky-top" style="font-size:10px; text-transform:uppercase; letter-spacing:0.5px; z-index:1;">
                    <tr>
                        <th class="ps-2 text-start">Customer Details</th>
                        <th class="text-center">Qty</th>
                        <th class="text-center">Courier</th>
                        <th class="text-end pe-2">Charge</th>
                    </tr>
                </thead>
                <tbody>
                    ${rows}
                    <tr class="bg-light border-top">
                        <td colspan="3" class="text-end fw-bold text-dark" style="font-size:11px;">TOTAL COURIER CHARGE:</td>
                        <td class="text-end fw-bold text-danger" style="font-size:13px;">₹${data.courier.totalAmount.toLocaleString()}</td>
                    </tr>
                </tbody>
            </table>
        </div>
    `;

    Swal.fire({
        title: `<div style="font-size:14px; font-weight:800; color:#1e293b; text-align:left;"><i class="fas fa-truck text-danger me-2"></i> ${displayDate}</div>`,
        html: html,
        width: '98%',
        padding: '0.8em 0.5em',
        showConfirmButton: false,
        showCloseButton: true,
        customClass: { popup: 'rounded-4 ios-popup' },
        didOpen: () => {
            $('.swal2-container').css('z-index', '999999');
            $('.swal2-close').css({ 'margin-top': '-5px', 'margin-right': '-5px' });
        }
    });
};

// 🔥 2. ACCOUNTS (SALARY) OVERVIEW - RESTORED OLD WHITE UI WITH FULL DETAILED BREAKDOWN & DATE FIX
window.renderPartnerList = function () {
    if (!dashboardData || !dashboardData.partners) return;
    let partners = dashboardData.partners;

    let mY = selectedDate.getFullYear();
    let mM = selectedDate.getMonth();
    let firstDateMs = Date.now();

    // Lifetime variables
    let lifeIncome = 0, lifeBottleCost = 0, lifeCourier = 0;

    // Monthly variables
    let monthIncome = 0, monthBottleCost = 0, monthCourier = 0, monthTotalCourier = 0;
    let monthOrders = 0, monthBottles = 0;
    let monthOtherExp = 0, monthMaterialExp = 0;
    let monthPaidCount = 0, monthDispatchedCount = 0;

    let orderBreakdown = {};
    let costBreakdown = {};
    let expenseCategories = { "Food": 0, "Travel": 0, "Ads": 0, "Refund": 0, "Other": [] };

    window.directProfits = {
        "Samad": { count: 0, orders: 0, travelEarned: 0, breakdown: {} },
        "Salam": { count: 0, orders: 0, travelEarned: 0, breakdown: {} },
        "Jazeela": { count: 0, orders: 0, travelEarned: 0, breakdown: {} }
    };

    let pendingUpdates = JSON.parse(localStorage.getItem('pendingUpdates') || "[]");

    if (!businessApi) allOrders.forEach(o => {
        // 🔥 STRICT FILTER: Local Status Update Check (Archive/Refund ഒഴിവാക്കാൻ)
        let sheetStatus = String(o.Status || o.status || 'Pending').trim().toLowerCase();
        let localStatusUpdate = pendingUpdates.find(u => u.oid === o.orderid && u.action !== 'meta' && u.action !== 'paidNum');
        let activeStatus = localStatusUpdate && localStatusUpdate.status ? String(localStatusUpdate.status).trim().toLowerCase() : sheetStatus;

        if (sheetStatus === 'archive' || sheetStatus === 'refunded') return;
        if (activeStatus === 'archive' || activeStatus === 'refunded') return;
        if (!['paid', 'dispatched', 'delivered', 'completed'].includes(activeStatus)) return;

        // 🔥 PRODUCT FILTER FIX FOR SALARY SECTION
        let productType = (o.product || o.Product || defaultProductName()).trim();
        if (typeof window.activeProducts !== 'undefined' && !window.activeProducts.has(productType)) return;

        let qty = parseInt(o.quantity || o.Quantity) || 1;

        // 🔥 FIX: Date പാർസറിലേക്ക് Order ID കൂടി അയക്കുന്നു
        let pDateStr = o.paidDate || o['Paid Date'] || o.timestamp || o.Date || o.date;
        let pDate = parseOrderDate(pDateStr, o.orderid);
        if (isNaN(pDate.getTime())) return;

        if (pDate.getTime() < firstDateMs) {
            firstDateMs = pDate.getTime();
        }

        let isThisMonth = (pDate.getFullYear() === mY && pDate.getMonth() === mM);

        let travelCharge = 0;
        let isDirect = false;
        let pName = "";

        if (o.adminMeta && o.adminMeta.includes('DDelivery')) {
            let match = o.adminMeta.match(/DDelivery([a-zA-Z]+)_(\d+)/);
            if (match) {
                isDirect = true;
                pName = match[1];
                travelCharge = parseInt(match[2]) || 0;
            }
        }

        let amt = parseInt(o.grandTotal || o.Grand_Total) || 0;
        if (isNaN(amt) || amt <= 0) {
            let pInfo = calculatePriceInfo(o, qty, o.state || o.State, o.provider || o.Courier_Provider);
            amt = parseInt(pInfo.total.replace(/[^0-9]/g, '')) || 0;
        }

        if (isDirect) {
            let standardPrice = (typeof courierRates !== 'undefined' && courierRates.prices && courierRates.prices[qty]) ? Number(courierRates.prices[qty]) : (qty * 650);
            amt = standardPrice;
        }

        let dbCost = parseInt(o.Product_Base_Cost || o.productBaseCost);
        let rowCost = (!isNaN(dbCost) && dbCost > 0) ? dbCost : (qty * 330);

        let actualC = 0, totalC = 0;
        if (!isDirect && activeStatus !== 'paid') {
            let dDateStr = o['Dispatched Date'] || o.Dispatched_Date || o.dispatchedDate || pDateStr;
            let dDate = parseOrderDate(dDateStr, o.orderid);

            actualC = parseFloat(o.actualCourierCost || o.Actual_Courier_Cost) || 0;
            totalC = parseFloat(o.Courier_Charge || o.courierCharge) || 0;
            if (totalC <= 0) totalC = getCourierRate(o.state || o.State, o.provider || o.Courier_Provider, qty);
            if (actualC <= 0) actualC = getBaseCourierRate(o.state || o.State, o.provider || o.Courier_Provider, qty);

            if (!isNaN(dDate.getTime()) && dDate.getFullYear() === mY && dDate.getMonth() === mM) {
                monthCourier += actualC;
                monthTotalCourier += totalC;
            }
        }

        lifeIncome += amt;
        lifeBottleCost += rowCost;
        lifeCourier += actualC;

        if (isThisMonth) {
            monthIncome += amt;
            monthBottleCost += rowCost;
            monthOrders++;
            monthBottles += qty;

            if (activeStatus === 'paid') monthPaidCount += qty;
            else monthDispatchedCount += qty;

            // 🔥 DYNAMIC PRODUCT NAME & PRICE GROUPING
            let pName = (o.product || o.Product || defaultProductName()).trim();
            let key = (pName.toLowerCase() === 'vanthen') ? `₹${amt}` : `₹${amt}(${pName})`;
            orderBreakdown[key] = (orderBreakdown[key] || 0) + 1;

            if (qty > 0) {
                let cKey = (pName.toLowerCase() === 'vanthen') ? `₹${Math.round(rowCost / qty)}` : `₹${Math.round(rowCost / qty)}(${pName})`;
                costBreakdown[cKey] = (costBreakdown[cKey] || 0) + qty;
            }

            if (isDirect && window.directProfits[pName]) {
                window.directProfits[pName].orders += 1;
                window.directProfits[pName].travelEarned += travelCharge;
                if (travelCharge > 0) {
                    window.directProfits[pName].breakdown[travelCharge] = (window.directProfits[pName].breakdown[travelCharge] || 0) + 1;
                }
            }
        }
    });

    let combinedExps = [];
    if (dashboardData.monthTimeline?.expense) combinedExps = combinedExps.concat(dashboardData.monthTimeline.expense);
    let offExps = JSON.parse(localStorage.getItem('pendingExpenses') || "[]");
    combinedExps = combinedExps.concat(offExps);

    let expMap = new Map();
    combinedExps.forEach(e => {
        let id = e.id || e.Expense_ID || ("RAND-" + Math.random() + e.amount);
        expMap.set(id, e);
    });

    let lifeOtherExp = dashboardData.lifetimeOtherExpense || 0;

    expMap.forEach(e => {
        let eDate = parseOrderDate(e.date);
        let catStr = String(e.category || e.cat || '').toLowerCase();
        let amt = parseFloat(e.amount || e.Amount) || 0;
        let isThisMonthExp = (eDate.getFullYear() === mY && eDate.getMonth() === mM);

        let isDeductible = !e.isCourier && !catStr.includes('salary') && !catStr.includes('refund') && !catStr.includes('material');

        if (isDeductible && String(e.id).includes('RAND')) {
            lifeOtherExp += amt;
        }

        if (isThisMonthExp) {
            if (isDeductible) {
                monthOtherExp += amt;
                if (catStr.includes('food')) expenseCategories["Food"] += amt;
                else if (catStr.includes('travel') || catStr.includes('transport')) expenseCategories["Travel"] += amt;
                else if (catStr.includes('ads') || catStr.includes('marketing')) expenseCategories["Ads"] += amt;
                else {
                    let note = e.vendor || e.desc || 'Office Exp';
                    expenseCategories["Other"].push(`₹${amt} (${note})`);
                }
            } else if (catStr.includes('material')) {
                monthMaterialExp += amt;
            } else if (catStr.includes('refund')) {
                expenseCategories["Refund"] += amt;
            }
        }
    });

    if (businessApi) {
        const totals=dashboardData.monthlyReport.totals,life=dashboardData.summary.lifetime,detail=dashboardData.details;
        monthIncome=totals.income;monthBottleCost=totals.productCost;monthCourier=totals.courier;monthTotalCourier=dashboardData.summary.monthly.delivery;monthOtherExp=totals.other;monthMaterialExp=totals.material;
        monthOrders=totals.orders;monthBottles=totals.units;monthPaidCount=detail.paidUnits;monthDispatchedCount=detail.dispatchedUnits;
        lifeIncome=life.income;lifeBottleCost=life.productCost;lifeCourier=life.courier;lifeOtherExp=life.other;
        orderBreakdown=detail.orderBreakdown;costBreakdown=detail.costBreakdown;
        window.directProfits=detail.directProfits;
        if(dashboardData.firstSale)firstDateMs=new Date(dashboardData.firstSale+'T00:00:00+05:30').getTime();
    }

    let salamTaken = dashboardData.partners["Salam"] ? (dashboardData.partners["Salam"].withdrawn || 0) : 0;
    let samadTaken = dashboardData.partners["Samad"] ? (dashboardData.partners["Samad"].withdrawn || 0) : 0;
    let jazeelaTaken = dashboardData.partners["Jazeela"] ? (dashboardData.partners["Jazeela"].withdrawn || 0) : 0;
    let totalSalaryTaken = salamTaken + samadTaken + jazeelaTaken;

    let actualBankBalance = lifeIncome - (lifeBottleCost + lifeCourier + lifeOtherExp + totalSalaryTaken);

    let totalExpense = monthBottleCost + monthCourier + monthOtherExp;
    let monthNetProfit = monthIncome - totalExpense;
    let liveProfit = monthNetProfit > 0 ? monthNetProfit : 0;

    let shares = { "Salam": Math.floor(liveProfit * 0.20), "Samad": Math.floor(liveProfit * 0.70), "Jazeela": Math.floor(liveProfit * 0.10) };

    if (businessApi) shares={...(dashboardData.monthlyReport.productShares||dashboardData.monthlyReport.partnerShares)};
    let avgBottleRate = monthBottles > 0 ? Math.round(monthBottleCost / monthBottles) : (businessApi ? 0 : 330);

    let todayDate = new Date();
    let isCurrentMonth = (mY === todayDate.getFullYear() && mM === todayDate.getMonth());

    let firstDateStr = KafakDates.format(new Date(firstDateMs),true);
    let todayStr = KafakDates.format(todayDate,true);

    let monthName = selectedDate.toLocaleString('en-US', { month: 'long', year: 'numeric' });
    let monthLabel = isCurrentMonth ? `This Month (${monthName})` : `${monthName} Overview`;

    let breakdownArr = []; for (let a in orderBreakdown) breakdownArr.push(`${a} x ${orderBreakdown[a]}`);
    let costBreakdownArr = []; for (let c in costBreakdown) costBreakdownArr.push(`${c} x ${costBreakdown[c]}`);

    let prevBtn = `<button type="button" class="btn btn-sm btn-light border shadow-sm px-2 py-0 text-primary" style="font-size:11px; border-radius:6px;" onclick="loadPreviousMonthDayBook()"><i class="fas fa-chevron-left"></i> Prev</button>`;
    let nextBtn = !isCurrentMonth ? `<button type="button" class="btn btn-sm btn-light border shadow-sm px-2 py-0 text-primary" style="font-size:11px; border-radius:6px;" onclick="loadNextMonthDayBook()">Next <i class="fas fa-chevron-right"></i></button>` : `<span style="width:50px;"></span>`;

    let html = `
    <div class="alert alert-info p-3 mb-3 shadow-sm border-info" style="border-radius:12px; background: linear-gradient(135deg, #f0f9ff, #e0f2fe);">
        <div class="d-flex justify-content-between align-items-center">
            <div class="d-flex align-items-center gap-2">
                <div class="bg-white text-info rounded-circle d-flex align-items-center justify-content-center shadow-sm" style="width:34px; height:34px;"><i class="fas fa-university"></i></div>
                <div>
                    <div style="font-size:10px; font-weight:800; color:#0284c7; text-transform:uppercase; letter-spacing:0.5px;">Est. Bank Balance</div>
                    <div style="font-size:9px; color:#0369a1; cursor:pointer; font-weight:bold;" onclick="$('#bankBreakdown').slideToggle();">View Calculation <i class="fas fa-chevron-down ms-1"></i></div>
                </div>
            </div>
            <div class="fw-bolder text-dark" style="font-size:18px;">₹${actualBankBalance.toLocaleString()}</div>
        </div>
        <div id="bankBreakdown" style="display:none; margin-top:12px; padding-top:12px; border-top:1px dashed #7dd3fc; font-size:11px;">
            <div class="mb-2 text-center text-primary fw-bold" style="font-size:9px; letter-spacing:0.5px; background: #e0f2fe; padding: 4px; border-radius: 4px;">LIFETIME BALANCE (${firstDateStr.toUpperCase()} - ${todayStr.toUpperCase()})</div>
            <div class="d-flex justify-content-between mb-1"><span>Lifetime Income:</span><span class="text-success fw-bold">+ ₹${lifeIncome.toLocaleString()}</span></div>
            <div class="d-flex justify-content-between mb-1"><span>Bottle / Base Cost:</span><span class="text-danger">- ₹${lifeBottleCost.toLocaleString()}</span></div>
            <div class="d-flex justify-content-between mb-1"><span>Courier Charges:</span><span class="text-danger">- ₹${lifeCourier.toLocaleString()}</span></div>
            <div class="d-flex justify-content-between mb-1"><span>Other Expenses:</span><span class="text-danger fw-bold">- ₹${lifeOtherExp.toLocaleString()}</span></div>
            
            <div class="d-flex justify-content-between mb-0 mt-2 pt-2 border-top border-info border-opacity-25">
                <span class="text-danger fw-bold">Partner Salary Taken:</span>
                <span class="text-danger fw-bold">- ₹${totalSalaryTaken.toLocaleString()}</span>
            </div>
            <div class="text-secondary mb-2 text-end" style="font-size:9px; font-weight:600;">
                (Samad: ₹${samadTaken.toLocaleString()} | Salam: ₹${salamTaken.toLocaleString()} | Jazi: ₹${jazeelaTaken.toLocaleString()})
            </div>

            <div class="text-end border-top pt-1 mt-1"><span class="fw-bolder text-dark" style="font-size:12px;">= ₹${actualBankBalance.toLocaleString()}</span></div>
        </div>
    </div>

    <div class="mb-3 p-3 bg-white border border-primary border-opacity-25 rounded-4 shadow-sm" style="font-size:12px;">
        <div class="d-flex justify-content-between align-items-center mb-3 border-bottom pb-2">
            ${prevBtn}
            <h6 class="fw-bold text-primary m-0 text-center flex-grow-1" style="font-size:12px; letter-spacing:0.5px;">
                <i class="fas fa-calendar-check me-1"></i> ${monthLabel}
            </h6>
            ${nextBtn}
        </div>
        
        <div class="d-flex justify-content-between mb-1">
            <span class="text-muted fw-bold">Sales: <span class="text-dark">${monthOrders}</span></span>
            <span class="text-muted fw-bold">Bottles: <span class="text-dark">${monthBottles}</span></span>
        </div>
        
        <div class="d-flex justify-content-between mb-2 pb-1 border-bottom border-secondary border-opacity-10" style="font-size: 10px;">
            <span class="text-success fw-bold"><i class="fas fa-check-circle"></i> Paid: ${monthPaidCount}</span>
            <span class="text-primary fw-bold"><i class="fas fa-shipping-fast"></i> Dispatched: ${monthDispatchedCount}</span>
        </div>
        
        <div class="text-secondary small mb-1 fst-italic mt-2" style="font-size:10px; line-height: 1.4;">
            <span class="fw-bold text-muted">Sales:</span> ${breakdownArr.join(', ')}
        </div>
        <div class="text-secondary small mb-2 fst-italic" style="font-size:10px; line-height: 1.4;">
            <span class="fw-bold text-muted">Base Cost:</span> ${costBreakdownArr.join(', ')}
        </div>
        
        <div class="d-flex justify-content-between align-items-center mt-3 mb-3 pb-2 border-bottom border-secondary border-opacity-25">
            <span style="font-size:13px; font-weight:bold; color:#475569;"><i class="fas fa-coins text-warning me-2"></i>Total Revenue</span>
            <span style="font-size:18px; font-weight:bold; color:#198754;">₹${monthIncome.toLocaleString()}</span>
        </div>

        <div class="mb-2 ps-3 border-start border-3 border-danger">
            <div class="text-danger fw-bold mb-2" style="font-size:11px; letter-spacing:0.5px;">MINUS EXPENSES (INCLUDED):</div>
            
            <div class="d-flex justify-content-between align-items-start mt-2">
                <div>
                    <div class="text-dark fw-bold" style="font-size:12px;">🍾 Bottle Making Cost</div>
                    <div class="text-muted" style="font-size:11px; font-weight:600;">(${monthBottles} bottles × ₹${avgBottleRate})</div>
                </div>
                <span class="text-danger fw-bold" style="font-size:13px;">- ₹${monthBottleCost.toLocaleString()}</span>
            </div>
            
            <div class="d-flex justify-content-between align-items-start mt-2">
                <div>
                    <div class="text-dark fw-bold" style="font-size:12px;">🚚 Courier & Transport</div>
                    <div class="text-muted" style="font-size:10px; font-weight:600;">(Total: ₹${monthTotalCourier.toLocaleString()} | Margin: ₹${(monthTotalCourier - monthCourier).toLocaleString()})</div>
                </div>
                <span class="text-danger fw-bold" style="font-size:13px;">- ₹${monthCourier.toLocaleString()}</span>
            </div>
            
            <div class="d-flex justify-content-between align-items-start mt-2 pb-2 border-bottom border-secondary border-opacity-25">
                <div>
                    <div class="text-dark fw-bold" style="font-size:12px;">🧾 Other Expenses</div>
                    <div class="text-danger opacity-75" style="font-size:10px; font-weight:600;">(Food, Travel, Ads, Misc)</div>
                </div>
                <span class="text-danger fw-bold" style="font-size:13px;">- ₹${monthOtherExp.toLocaleString()}</span>
            </div>
        </div>

        ${expenseCategories["Food"] > 0 ? `<div class="d-flex justify-content-between mb-1" style="font-size:10px;"><span class="text-muted ps-2">🍔 Food:</span><span class="text-danger fw-bold">- ₹${expenseCategories["Food"].toLocaleString()}</span></div>` : ''}
        ${expenseCategories["Travel"] > 0 ? `<div class="d-flex justify-content-between mb-1" style="font-size:10px;"><span class="text-muted ps-2">⛽ Travel:</span><span class="text-danger fw-bold">- ₹${expenseCategories["Travel"].toLocaleString()}</span></div>` : ''}
        ${expenseCategories["Ads"] > 0 ? `<div class="d-flex justify-content-between mb-1" style="font-size:10px;"><span class="text-muted ps-2">📢 Ads:</span><span class="text-danger fw-bold">- ₹${expenseCategories["Ads"].toLocaleString()}</span></div>` : ''}
        
        ${expenseCategories["Other"].length > 0 ? `
            <div class="d-flex justify-content-between align-items-start mb-1" style="font-size:10px;">
                <span class="text-muted ps-2">📝 Other:</span>
                <span class="text-danger fw-bold text-end">${expenseCategories["Other"].join('<br>')}</span>
            </div>` : ''}
            
        ${expenseCategories["Refund"] > 0 ? `<div class="d-flex justify-content-between mb-1 mt-2" style="font-size:10px;"><span class="text-muted ps-2">💸 Refund:</span><div><span class="text-secondary fw-bold">₹${expenseCategories["Refund"].toLocaleString()}</span> <span class="badge bg-info bg-opacity-10 text-info ms-1" style="font-size:7px;">EXCLUDED</span></div></div>` : ''}
        
        <div class="mt-3 p-2 rounded" style="background: rgba(13, 202, 240, 0.1); border-left: 3px solid #0dcaf0;">
            <div class="d-flex justify-content-between align-items-center">
                <div>
                    <div class="text-info fw-bold" style="font-size:12px;"><i class="fas fa-ban me-1"></i> 📦 Material Purchases</div>
                    <div class="text-info opacity-75" style="font-size:10px; font-weight:600;">(EXCLUDED from deduction)</div>
                </div>
                <span class="text-info fw-bold" style="font-size:13px;">₹${monthMaterialExp.toLocaleString()}</span>
            </div>
        </div>

        <div class="d-flex justify-content-between align-items-center mt-4 pt-3 border-top border-secondary border-opacity-25">
            <span class="fw-bold text-uppercase text-dark" style="font-size:14px; letter-spacing:1px;">Actual Net Profit</span>
            <span class="${liveProfit >= 0 ? 'text-success' : 'text-danger'} fw-bolder" style="font-size:24px;">
                ₹${liveProfit.toLocaleString()}
            </span>
        </div>

        <div class="bg-light p-2 rounded-3 border mt-3">
            <div class="d-flex justify-content-between mb-1" style="font-size:11px;">
                <span class="fw-bold text-secondary">${businessApi?'Salam':'Salam (20%)'}:</span>
                <span class="fw-bold text-dark">₹${(shares.Salam||0).toLocaleString()}</span>
            </div>
            <div class="d-flex justify-content-between mb-1" style="font-size:11px;">
                <span class="fw-bold text-secondary">${businessApi?'Samad':'Samad (70%)'}:</span>
                <span class="fw-bold text-dark">₹${(shares.Samad||0).toLocaleString()}</span>
            </div>
            <div class="d-flex justify-content-between" style="font-size:11px;">
                <span class="fw-bold text-secondary">${businessApi?'Jazeela':'Jazeela (10%)'}:</span>
                <span class="fw-bold text-dark">₹${(shares.Jazeela||0).toLocaleString()}</span>
            </div>
        </div>
    </div>`;

    if (isCurrentMonth) {
        for (let [name, data] of Object.entries(partners)) {
            let sheetPrevBal = typeof data === 'object' ? data.curr : data;
            let withdrawnAmt = data.withdrawn || 0;
            // Cumulative settlements include their linked ledger entry: add only the prior portion.
            const priorSettledPaise = Math.max(0, ...(data.withdrawals || []).map(row =>
                Number.isFinite(Number(row.settledTotal)) ? Math.max(0, Math.round(Number(row.settledTotal) * 100) - Math.round(Number(row.amount) * 100)) : 0));
            const lifetimeTaken = (Math.round(withdrawnAmt * 100) + priorSettledPaise) / 100;
            const salaryMoney = amount => Number(amount).toLocaleString('en-IN', {minimumFractionDigits:2,maximumFractionDigits:2});
            let thisMonthShare = shares[name] || 0;

            let dd = window.directProfits[name];
            let extraProfitAmt = dd ? dd.travelEarned : 0;
            let pastProfit = sheetPrevBal + withdrawnAmt;

            let defaultBal = (Math.round(pastProfit * 100) - Math.round(withdrawnAmt * 100) + Math.round(extraProfitAmt * 100)) / 100;
            let checkedBal = (Math.round(pastProfit * 100) + Math.round(thisMonthShare * 100) - Math.round(withdrawnAmt * 100) + Math.round(extraProfitAmt * 100)) / 100;

            if (data.batch) { defaultBal = checkedBal = data.batch.balance; }
            let bdText = (dd && Object.keys(dd.breakdown).length > 0) ? `(${Object.entries(dd.breakdown).map(([c, t]) => c + 'x' + t).join(', ')})` : "";

            html += `
            <div class="partner-card p-3 mb-2 border rounded-4 shadow-sm" data-partner="${name}" onclick="selectPartnerWithCheck('${name}', ${defaultBal}, ${checkedBal})" style="cursor:pointer; background:#fff;">
                <div class="d-flex align-items-center w-100">
                    <div class="me-3"><i class="fas fa-user-circle text-muted" style="font-size: 36px;"></i></div>
                    <div class="flex-grow-1">
                        <div class="fw-bolder text-dark" style="font-size:15px;">${name}</div>
                        <div class="text-success fw-bold mt-1 mb-2" id="bal-disp-${name}" style="font-size:13px;">Final Bal: ₹${Number(defaultBal).toLocaleString('en-IN')}</div>
                        
                        <div class="p-2 bg-light rounded border border-secondary border-opacity-10" style="${data.batch ? 'display:none' : ''}">
                            <div class="d-flex justify-content-between text-muted" style="font-size:10px; font-weight:600;"><span>Past Balance:</span><span class="text-dark">₹${pastProfit.toLocaleString('en-IN')}</span></div>
                            <div class="d-flex justify-content-between align-items-center text-muted mt-1" style="font-size:10px; font-weight:600;">
                                <span>Monthly Share: <span class="text-primary">+ ₹${thisMonthShare.toLocaleString('en-IN')}</span></span>
                                <div class="form-check form-switch m-0" onclick="event.stopPropagation();"><input class="form-check-input border-primary" type="checkbox" id="cb-inc-${name}" onchange="updatePartnerBal('${name}', ${defaultBal}, ${checkedBal})" style="transform: scale(0.85); cursor: pointer;"></div>
                            </div>
                            ${withdrawnAmt > 0 ? `<div class="d-flex justify-content-between text-muted mt-1 pt-1 border-top" style="font-size:10px; font-weight:600;"><span>Total Taken:</span><span class="text-danger">₹${salaryMoney(lifetimeTaken)}</span></div>` : ''}
                            ${priorSettledPaise > 0 ? `<div class="text-muted mt-1" style="font-size:10px;line-height:1.6;"><div class="d-flex justify-content-between gap-2"><span>Earlier settled payments:</span><span>₹${salaryMoney(priorSettledPaise / 100)}</span></div><div class="d-flex justify-content-between gap-2"><span>Recorded withdrawals:</span><span>₹${salaryMoney(withdrawnAmt)}</span></div><div style="font-size:9px;">Earlier payments already settled against old earnings.</div></div>` : ''}
                        </div>

                        ${data.batch ? `<div class="p-2 bg-light rounded border" style="font-size:11px;line-height:1.7"><b>Current batch · From ${data.batch.start}</b><div>Earned: ₹${salaryMoney(data.batch.earned)}</div><div>Batch withdrawals: ₹${salaryMoney(data.batch.paid)}</div><div>Total Taken (all time): ₹${salaryMoney(lifetimeTaken)}</div><div class="text-warning-emphasis border-top mt-1 pt-1">${data.batch.previous ? `Previous batch · ${data.batch.previous['Batch Start']} to ${data.batch.previous['Batch End']}<br>Earned: ₹${salaryMoney(data.batch.previous.Earnings)} · Paid: ₹${salaryMoney(data.batch.previous.Withdrawals)}<br><b>Old batch balance: ₹${salaryMoney(data.batch.previous['Payable Balance'])}</b><br>Reviewed 21 Oct 2026 · Separate; not added above.` : 'Previous batch: Review pending<br>Excluded from current payable.'}</div></div>` : ''}
                        ${!data.batch && dd && dd.orders > 0 ? `
                        <div class="mt-2 p-2 bg-warning bg-opacity-10 border border-warning border-opacity-25 rounded-3">
                            <div class="d-flex justify-content-between align-items-center" style="font-size:10px;">
                                <span class="fw-bold text-dark"><i class="fas fa-motorcycle text-warning"></i> Direct Profit ${bdText}:</span>
                                <span class="fw-bold text-success">+ ₹${extraProfitAmt.toLocaleString()}</span>
                            </div>
                        </div>` : ''}

                        ${withdrawnAmt > 0 ? `<div class="salary-withdrawal-history mt-2 text-end text-muted" style="font-size:9px;">Last Taken: <b>₹${data.lastAmt.toLocaleString('en-IN')}</b> (${data.lastDate})</div>` : ''}
                    </div>
                    <div class="ms-2"><i class="far fa-circle text-muted check-icon" style="font-size: 22px;"></i></div>
                </div>
            </div>`;
        }
    } else {
        html += `
        <div class="text-center mt-3 mb-2 text-danger fw-bold bg-danger bg-opacity-10 p-3 rounded-4 border border-danger border-opacity-25" style="font-size:11px;">
            <i class="fas fa-lock fs-5 mb-2"></i><br>സാലറി കാണാൻ ഈ മാസത്തെ (Current Month) റിപ്പോർട്ട് എടുക്കുക.
            <div class="mt-3"><button type="button" class="btn btn-sm btn-danger fw-bold shadow-sm rounded-pill px-4" onclick="jumpToCurrentMonth()">Go to This Month</button></div>
        </div>`;
    }

    $('#partner-list').html(html);
    window.mountSalaryShares?.(businessApi);
    window.mountSalaryWithdrawalHistory?.(partners);
};
// 🔥 NEW: SALARY CHECKBOX HELPER FUNCTIONS
window.updatePartnerBal = function (name, defaultBal, checkedBal) {
    let isChecked = document.getElementById(`cb-inc-${name}`).checked;
    let newBal = isChecked ? checkedBal : defaultBal;

    // കാർഡിലെ തുക അപ്ഡേറ്റ് ചെയ്യുന്നു
    document.getElementById(`bal-disp-${name}`).innerText = `Final Bal: ₹${newBal.toLocaleString('en-IN')}`;

    // ഈ കാർഡ് ഓൾറെഡി സെലക്ട് ചെയ്തതാണെങ്കിൽ (Tick ഇട്ടതാണെങ്കിൽ) ഫോമിലെ തുകയും മാറ്റുന്നു
    if ($(`.partner-card[data-partner="${name}"]`).hasClass('selected')) {
        $('#exp-amount').val(Number(newBal).toFixed(2));
    }
};

window.selectPartnerWithCheck = function (name, defaultBal, checkedBal) {
    let cb = document.getElementById(`cb-inc-${name}`);
    let isChecked = cb ? cb.checked : false;
    let finalBal = isChecked ? checkedBal : defaultBal;

    // നിലവിലുള്ള selectPartner ഫംഗ്ഷൻ വിളിക്കുന്നു
    selectPartner(name, finalBal);
};

// ==========================================
// 🔥 GOOGLE SHEET INTEGRATED LIVE INVENTORY (With Safety Lock)
// ==========================================
window.globalInventoryDB = null;
window.isInventoryLoaded = false; // 🔥 Safety Flag


window.fetchInventoryBg = function () {
    adminServiceFetch(scriptURL, {
        method: 'POST',
        body: JSON.stringify({ action: 'getInventory' })
    })
        .then(res => res.json())
        .then(res => {
            if (res.result === 'success') {
                try {
                    let parsed = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
                    window.globalInventoryDB = (parsed && Object.keys(parsed).length > 0) ? parsed : {};
                    window.isInventoryLoaded = true;
                } catch (e) {
                    window.globalInventoryDB = {};
                    window.isInventoryLoaded = true;
                }

                // 🔥 ശരിയായ സ്ഥലം: ഡാറ്റ കിട്ടിക്കഴിഞ്ഞാലുടൻ ഇവ രണ്ടും റൺ ചെയ്യുക
                if (typeof renderLiveStockTracker === 'function') renderLiveStockTracker();
                window.updatePrintPrediction();
            }
        }).catch(err => {
            console.log('Inventory fetch error', err);
            if (typeof renderLiveStockTracker === 'function') renderLiveStockTracker();
        });
};

// 🔥 SMART YIELD TRACKING LOGIC & CSS
if (!$('#inv-custom-css').length) {
    $('<style id="inv-custom-css">').html(`
        .blink-bg { animation: blinker 1.5s linear infinite; } 
        @keyframes blinker { 50% { opacity: 0.5; } }
        .inv-card { transition: transform 0.2s ease, box-shadow 0.2s ease; }
        .inv-card:hover { transform: translateY(-2px); box-shadow: 0 8px 15px rgba(0,0,0,0.08) !important; }
    `).appendTo('head');
}

// Local time കൃത്യമായി കിട്ടാൻ
function getLocalIsoString(dateObj) {
    let tzoffset = (new Date()).getTimezoneOffset() * 60000;
    return (new Date(dateObj - tzoffset)).toISOString().slice(0, 16);
}


// റെക്കോർഡിങ് തുടങ്ങാൻ
window.startRecording = function (key) {
    let nowStr = getLocalIsoString(new Date());
    Swal.fire({
        title: `<div style="font-size:18px;"><i class="fas fa-video text-danger blink-bg me-2"></i>Start Recording</div>`,
        html: `
        <div class="text-start mt-2">
            <label class="fw-bold small text-muted text-uppercase mb-1" style="font-size:10px;">Select Start Date & Time</label>
            <input type="datetime-local" id="rec-start-time" class="form-control fw-bold text-primary text-center fs-5 shadow-sm" value="${nowStr}">
            <div class="text-muted mt-3" style="font-size:12px; line-height:1.4;">പുതിയ <b>${key.toUpperCase()}</b> സ്റ്റാർട്ട് ചെയ്യുകയാണോ?<br>ഇതുമുതൽ തീരുന്നതുവരെ പാക്ക് ചെയ്യുന്ന ഓർഡറുകൾ സിസ്റ്റം കൃത്യമായി ട്രാക്ക് ചെയ്തു തുടങ്ങും.</div>
        </div>
        `,
        showCancelButton: true,
        confirmButtonText: "Start Recording",
        confirmButtonColor: "#dc3545",
        customClass: { popup: 'rounded-4' }
    }).then((res) => {
        if (res.isConfirmed) {
            if (!window.isInventoryLoaded || !window.globalInventoryDB) { showToast('error', 'Syncing... Please wait!'); return; }
            let db = window.globalInventoryDB;
            let startTime = document.getElementById('rec-start-time').value;

            if (!db[key]) db[key] = {};
            db[key].recordStartTime = new Date(startTime).toISOString();

            Swal.fire({ title: 'Starting...', didOpen: () => Swal.showLoading() });
            adminServiceFetch(scriptURL, {
                method: 'POST',
                body: JSON.stringify({ action: 'saveInventory', inventory: db })
            }).then(() => {
                window.globalInventoryDB = db;
                renderLiveStockTracker();
                Swal.fire('Started!', 'System is now tracking usage.', 'success');
            });
        }
    });
};

function getTrackType(key) {
    if (['tape', 'box', 'a6paper'].includes(key)) return 'Order';
    if (['cyan', 'magenta', 'yellow', 'black', 'sticker'].includes(key)) return 'Print';
    return 'Bottle';
}

window.recalcRecordCount = async function (key) {
    let startStr = document.getElementById('rec-stop-start').value;
    let endStr = document.getElementById('rec-stop-end').value;

    let startTime = new Date(startStr).getTime();
    let endTime = new Date(endStr).getTime();

    if(businessApi){
        const request=(window.businessRecordingRequest||0)+1;window.businessRecordingRequest=request;
        try{
            const result=await businessApi.request('/admin/inventory-count?'+new URLSearchParams({key,start:new Date(startTime).toISOString(),end:new Date(endTime).toISOString()}));
            if(request!==window.businessRecordingRequest)return;
            document.getElementById('rec-calc-count').innerText=result.count;recalcRecordAvg();
        }catch(error){showToast('error',error.message);}
        return;
    }
    let count = 0;
    let trackType = getTrackType(key);

    allOrders.forEach(o => {
        let status = String(o.Status || 'Pending').trim();
        let metaStr = String(o.adminMeta || '');
        let oDateStr = o['Dispatched Date'] || o.paidDate || o.timestamp;
        let oDate = new Date(oDateStr).getTime();

        if (isNaN(oDate) && typeof parseOrderDate === 'function') oDate = parseOrderDate(oDateStr).getTime();

        let qty = parseInt(o.quantity) || 1;
        let isBulk = String(o.name || '').toLowerCase().includes('bulk') || String(o['App / Web'] || '').toLowerCase().includes('offline');

        if (!isBulk) {
            if (trackType === 'Print' || key === 'sticker') {
                let pTimeMatch = metaStr.match(/P_(\d+)/);
                let pTime = pTimeMatch ? parseInt(pTimeMatch[1]) : oDate;
                if (metaStr.includes('S') && pTime >= startTime && pTime <= endTime) {
                    count += qty;
                }
            } else if (!isNaN(oDate) && oDate >= startTime && oDate <= endTime) {
                if (key === 'a6paper' && ['Paid', 'Dispatched', 'Delivered', 'Completed'].includes(status)) {
                    count += 1;
                } else if (trackType === 'Order' && ['Dispatched', 'Delivered', 'Completed'].includes(status)) {
                    count += 1;
                } else if (trackType === 'Bottle' && ['Dispatched', 'Delivered', 'Completed'].includes(status)) {
                    count += qty;
                }
            }
        }
    });

    document.getElementById('rec-calc-count').innerText = count;
    recalcRecordAvg();
};

window.recalcRecordAvg = function () {
    let count = parseFloat(document.getElementById('rec-calc-count').innerText) || 0;
    let consumed = parseFloat(document.getElementById('rec-consumed').value) || 0;
    let avg = count > 0 ? (consumed / count) : 0;
    document.getElementById('rec-avg').value = avg.toFixed(4);
};

// റെക്കോർഡിങ് അവസാനിക്കുമ്പോൾ കാൽക്കുലേറ്റ് ചെയ്യാനും സേവ് ചെയ്യാനും (With Smart Dropdown)
window.stopRecording = function (key) {
    if (!window.isInventoryLoaded || !window.globalInventoryDB) { showToast('error', 'Syncing... Please wait!'); return; }
    let db = window.globalInventoryDB;
    let startTimeIso = db[key].recordStartTime;
    let startStr = getLocalIsoString(new Date(startTimeIso));
    let endStr = getLocalIsoString(new Date());
    let trackType = getTrackType(key);

    Swal.fire({
        title: `<div style="font-size:18px;"><i class="fas fa-stop-circle text-danger me-2"></i>Stop & Calculate</div>`,
        html: `
        <div class="text-start bg-light p-3 rounded-4 border border-secondary border-opacity-25 mt-2">
            <div class="row g-2 mb-3">
                <div class="col-6">
                    <label class="fw-bold small text-muted" style="font-size:10px;">Start Time</label>
                    <input type="datetime-local" id="rec-stop-start" class="form-control form-control-sm fw-bold" value="${startStr}" onchange="recalcRecordCount('${key}')">
                </div>
                <div class="col-6">
                    <label class="fw-bold small text-muted" style="font-size:10px;">End Time</label>
                    <input type="datetime-local" id="rec-stop-end" class="form-control form-control-sm fw-bold" value="${endStr}" onchange="recalcRecordCount('${key}')">
                </div>
            </div>
            
            <div class="d-flex justify-content-between align-items-center mb-3 p-2 bg-white rounded border border-primary border-opacity-25 shadow-sm">
                <span class="fw-bold text-secondary" style="font-size:11px;">Calculated ${trackType}s:</span>
                <span class="fs-4 fw-bolder text-primary" id="rec-calc-count">0</span>
            </div>
            
            <label class="fw-bold small text-muted text-uppercase" style="font-size:10px;">Consumed Quantity (എത്ര എണ്ണം തീർന്നു?)</label>
            <div class="input-group input-group-sm mb-3 shadow-sm">
                <input type="number" id="rec-consumed" class="form-control fw-bold fs-5 text-center" value="1" step="0.01" oninput="recalcRecordAvg()">
                <span class="input-group-text bg-white text-muted fw-bold">Unit(s)</span>
            </div>
            
            <label class="fw-bold small text-muted text-uppercase" style="font-size:10px;">Calculated Average (Per ${trackType})</label>
            <input type="number" id="rec-avg" class="form-control fw-bold text-success fs-6 text-center bg-white shadow-sm border-success border-opacity-50 mb-3" readonly value="0" step="0.0001">

            <label class="fw-bold small text-muted text-uppercase" style="font-size:10px;"><i class="fas fa-cog"></i> Save Mode (എങ്ങനെ സേവ് ചെയ്യണം?)</label>
            <select id="rec-save-mode" class="form-select form-select-sm fw-bold border-primary text-primary shadow-sm text-center" style="font-size:12px;">
                <option value="latest" selected>Use Latest Average (പുതിയത് മാത്രം)</option>
                <option value="combine">Combine with Old Average (രണ്ടും കൂടി ചേർക്കുക)</option>
            </select>
        </div>
        `,
        showCancelButton: true,
        confirmButtonText: "Save New Formula",
        confirmButtonColor: "#198754",
        customClass: { popup: 'rounded-4' },
        didOpen: () => { recalcRecordCount(key); },
        preConfirm: () => {
            return {
                avg: parseFloat(document.getElementById('rec-avg').value) || 0,
                mode: document.getElementById('rec-save-mode').value
            };
        }
    }).then((res) => {
        if (res.isConfirmed) {
            let currentNewAvg = res.value.avg;
            let saveMode = res.value.mode;
            let oldAvg = parseFloat(db[key].avgUsage) || 0;

            // 🔥 Dropdown-ലെ ഓപ്ഷൻ അനുസരിച്ച് കാൽക്കുലേറ്റ് ചെയ്യുന്നു
            let finalAvg = currentNewAvg;
            if (saveMode === 'combine' && oldAvg > 0) {
                finalAvg = (oldAvg + currentNewAvg) / 2; // രണ്ടും കൂട്ടി പകുതി എടുക്കുന്നു
            }

            db[key].avgUsage = finalAvg; // ഫൈനൽ ആവറേജ് സേവ് ചെയ്യുന്നു
            db[key].recordStartTime = null;

            db[key].ratioQty = parseFloat(document.getElementById('rec-calc-count').innerText) || 1;
            db[key].ratioUnit = parseFloat(document.getElementById('rec-consumed').value) || 1;

            Swal.fire({ title: 'Saving...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
            adminServiceFetch(scriptURL, {
                method: 'POST',
                body: JSON.stringify({ action: 'saveInventory', inventory: db })
            }).then(() => {
                window.globalInventoryDB = db;
                renderLiveStockTracker();
                Swal.fire('Saved!', 'System will use this new formula.', 'success');
            });
        }
    });
};

// 🔥 ADVANCED LIVE STOCK & YIELD TRACKER LOGIC (With List View & Global Counts)
window.getLiveStockHtml = function (isExpanded = false) {
    const standardItems = businessApi ? window.businessInventoryUsage.layout.standardItems : {
        bottles: { name: 'Empty Bottles', unit: 'Nos', icon: 'fa-wine-bottle', color: 'primary', track: 'bottle', defAvg: 1, trkLbl: 'Btl' },
        honey: { name: 'Raw Honey', unit: 'KG', icon: 'fa-tint', color: 'warning', track: 'bottle', defAvg: 0.65, trkLbl: 'Btl' },
        pouch: { name: 'Shrink Pouch', unit: 'Nos', icon: 'fa-shopping-bag', color: 'primary', track: 'bottle', defAvg: 1, trkLbl: 'Btl' },
        tape: { name: 'Packing Tape', unit: 'Rolls', icon: 'fa-tape', color: 'secondary', track: 'order', defAvg: 0.05, trkLbl: 'Ord' },
        box: { name: 'Packing Box', unit: 'Nos', icon: 'fa-box', color: 'success', track: 'order', defAvg: 1, trkLbl: 'Ord' },
        roll: { name: 'Plastic Roll', unit: 'KG', icon: 'fa-scroll', color: 'info', track: 'bottle', defAvg: 0.005, trkLbl: 'Btl' },
        sticker: { name: 'Sticker (A4)', unit: 'Shts', icon: 'fa-sticky-note', color: 'danger', track: 'print', defAvg: 0.2, trkLbl: 'Stk' },
        a6paper: { name: 'A6 Paper', unit: 'Nos', icon: 'fa-file-alt', color: 'dark', track: 'order', defAvg: 1, trkLbl: 'Ord' }
    };

    const inkItems = businessApi ? window.businessInventoryUsage.layout.inkItems : {
        cyan: { name: 'Cyan Ink', unit: 'ML', icon: 'fa-fill-drip', color: 'info', track: 'print', defAvg: 0.05, trkLbl: 'Stk' },
        magenta: { name: 'Magenta Ink', unit: 'ML', icon: 'fa-fill-drip', color: 'danger', track: 'print', defAvg: 0.05, trkLbl: 'Stk' },
        yellow: { name: 'Yellow Ink', unit: 'ML', icon: 'fa-fill-drip', color: 'warning', track: 'print', defAvg: 0.05, trkLbl: 'Stk' },
        black: { name: 'Black Ink', unit: 'ML', icon: 'fa-fill-drip', color: 'dark', track: 'print', defAvg: 0.05, trkLbl: 'Stk' }
    };

    let db = window.globalInventoryDB;
    if (!db) return `<div id="live-stock-box" class="text-center p-4 bg-white border rounded-4 shadow-sm mb-4 text-primary fw-bold small"><i class="fas fa-spinner fa-spin me-2"></i> Syncing Live Inventory from Sheet...</div>`;

    for (let k in standardItems) { if (!db[k]) db[k] = { total: 0, start: "", exempt: 0, excludedOids: [] }; if (!db[k].excludedOids) db[k].excludedOids = []; }
    for (let k in inkItems) { if (!db[k]) db[k] = { total: 0, start: "", exempt: 0, excludedOids: [] }; if (!db[k].excludedOids) db[k].excludedOids = []; }

    let used = {}; let counts = {};
    window.inventoryDetailsMap = {};
    window.inventoryLiveCounts = {}; // 🔥 ഗ്ലോബൽ ആയി ടോട്ടൽ കൗണ്ട് സേവ് ചെയ്യാൻ

    for (let k in standardItems) { used[k] = 0; counts[k] = 0; window.inventoryDetailsMap[k] = []; }
    for (let k in inkItems) { used[k] = 0; counts[k] = 0; window.inventoryDetailsMap[k] = []; }

    let pendingUpdates = JSON.parse(localStorage.getItem('pendingUpdates') || "[]");

    if(!businessApi) allOrders.forEach(o => {
        let localStatusUpdate = pendingUpdates.find(u => u.oid === o.orderid && u.action !== 'meta' && u.action !== 'paidNum');
        let status = localStatusUpdate && localStatusUpdate.status ? localStatusUpdate.status : String(o.Status || 'Pending').trim();

        let localMeta = pendingUpdates.find(u => u.oid === o.orderid && u.action === 'meta' && u.meta !== undefined);
        let metaStr = String((localMeta && localMeta.meta !== undefined) ? localMeta.meta : (o.adminMeta || ''));

        let oDateRaw = o.timestamp || o['Paid Date'] || o.Date;
        if (!oDateRaw) return;

        let oDate = new Date(oDateRaw);
        if (isNaN(oDate.getTime()) && typeof parseOrderDate === 'function') oDate = parseOrderDate(oDateRaw);
        if (isNaN(oDate.getTime())) return;

        let qty = parseInt(o.quantity) || parseInt(o.Quantity) || 1;
        let isLocalSale = String(o.type || o.house || o.name || '').toLowerCase().includes('local sale') || String(o.name || '').toLowerCase() === 'walk-in customer';
        let isPartnerBulk = String(o.type || o.house || o.name || '').toLowerCase().includes('partner bulk');
        let isBulk = isLocalSale || isPartnerBulk || String(o['App / Web'] || '').toLowerCase().includes('offline');
        let desc = String(o.desc || o.message || '').toLowerCase();

        let pTimeMatch = metaStr.match(/P_(\d+)/);
        let printTime = pTimeMatch ? parseInt(pTimeMatch[1]) : oDate.getTime();

        let dDateRaw = o['Dispatched Date'] || o['Delivered Date'];
        let dDateMs = NaN;
        if (dDateRaw) {
            let dDate = new Date(dDateRaw);
            if (isNaN(dDate.getTime()) && typeof parseOrderDate === 'function') dDate = parseOrderDate(dDateRaw);
            dDateMs = dDate.getTime();
        }
        let actionTime = !isNaN(dDateMs) ? dDateMs : (status === 'Paid' ? printTime : oDate.getTime());

        const calculateItem = (k, itemObj) => {
            if (!db[k].start) return;
            if (o.orderid && db[k].excludedOids && db[k].excludedOids.includes(o.orderid)) return; // Remove അടിച്ചവ ഒഴിവാക്കുന്നു

            let startMs = new Date(db[k].start).getTime();
            let checkTime = (itemObj.track === 'print') ? printTime : actionTime;

            if (checkTime >= startMs) {
                let avg = db[k].avgUsage !== undefined ? parseFloat(db[k].avgUsage) : itemObj.defAvg;
                let prevCount = counts[k];

                if (itemObj.track === 'print') {
                    if (metaStr.includes('S') && printTime >= startMs) {
                        used[k] += isBulk ? 0 : qty * avg;
                        counts[k] += isBulk ? 0 : qty;
                    }
                } else if (k === 'a6paper') {
                    if (['Paid', 'Dispatched', 'Delivered', 'Completed'].includes(status) || isBulk) {
                        used[k] += isBulk ? 0 : 1 * avg;
                        counts[k] += isBulk ? 0 : 1;
                    }
                } else if (['Dispatched', 'Delivered', 'Completed'].includes(status) || isBulk) {
                    if (itemObj.track === 'bottle') {
                        if (k === 'honey') {
                            if (isPartnerBulk) {
                                let match = desc.match(/(\d+(?:\.\d+)?)gm/);
                                if (match) used.honey += (parseFloat(match[1]) / 1000);
                                counts.honey += 1;
                            } else if (isLocalSale) {
                                if (desc.includes('650g')) { used.honey += (qty * 0.65); counts.honey += qty; }
                                else if (desc.includes('500g')) { used.honey += (qty * 0.50); counts.honey += qty; }
                                else if (desc.includes('300g')) { used.honey += (qty * 0.30); counts.honey += qty; }
                                else if (desc.includes('1kg')) { used.honey += (qty * 1.0); counts.honey += qty; }
                                else { used.honey += (qty * avg); counts.honey += qty; }
                            } else { used.honey += (qty * avg); counts.honey += qty; }
                        } else if (k === 'bottles') {
                            if (isPartnerBulk) { used.bottles += 0; }
                            else if (isLocalSale) { if (desc.includes('650g')) { used.bottles += (qty * avg); counts.bottles += qty; } }
                            else { used.bottles += (qty * avg); counts.bottles += qty; }
                        } else { used[k] += isBulk ? 0 : qty * avg; counts[k] += isBulk ? 0 : qty; }
                    } else if (itemObj.track === 'order') {
                        used[k] += isBulk ? 0 : 1 * avg; counts[k] += isBulk ? 0 : 1;
                    }
                }

                let addedQty = counts[k] - prevCount;
                if (addedQty > 0 && o.orderid) {
                    window.inventoryDetailsMap[k].push({
                        oid: o.orderid,
                        name: o.name || 'Local Sale',
                        phone: String(o.phone || '').replace(/[^0-9]/g, '').slice(-10),
                        date: checkTime,
                        qty: addedQty
                    });
                }
            }
        };

        for (let k in standardItems) calculateItem(k, standardItems[k]);
        for (let k in inkItems) calculateItem(k, inkItems[k]);
    });

    if(businessApi){
        used={...window.businessInventoryUsage.used};counts={...window.businessInventoryUsage.counts};
        window.inventoryDetailsMap=window.businessInventoryUsage.details;
    }

    const buildCard = (k, itemObj, isInk = false) => {
        let isStarted = db[k].start ? true : false;

        let baseCount = isStarted ? (counts[k] || 0) : 0;
        let countOffset = parseFloat(db[k].countOffset) || 0;
        let liveCount = Math.max(0, baseCount + countOffset);

        window.inventoryLiveCounts[k] = liveCount; // 🔥 പോപ്പപ്പിലേക്ക് എടുക്കാൻ സേവ് ചെയ്യുന്നു

        let avg = db[k].avgUsage !== undefined ? parseFloat(db[k].avgUsage) : itemObj.defAvg;

        let actualUsed = isStarted ? Math.max(0, (used[k] + (countOffset * avg)) - (parseFloat(db[k].exempt) || 0)) : 0;
        let bal = Math.max(0, db[k].total - actualUsed);

        let pct = db[k].total > 0 ? Math.min(100, (actualUsed / db[k].total) * 100) : 0;
        let alertClass = bal <= (db[k].total * 0.15) ? 'danger' : itemObj.color;
        let dec = (k === 'bottles' || k === 'box' || k === 'pouch' || k === 'a6paper') ? 0 : 2;

        let balDisplay = `${bal.toFixed(dec)} <span class="text-muted fw-normal" style="font-size:9px;">${itemObj.unit}</span>`;

        if (k === 'sticker') {
            let historicalRatio = 5;
            let totalSheetsPurchased = parseFloat(db[k].total || 0);
            let exemptSheets = parseFloat(db[k].exempt || 0);
            let totalCapacityStickers = (totalSheetsPurchased - exemptSheets) * historicalRatio;

            let remainingStickers = Math.round(totalCapacityStickers - liveCount);
            if (remainingStickers < 0) remainingStickers = 0;

            let fullSheets = Math.floor(remainingStickers / historicalRatio);
            let looseStickers = Math.round(remainingStickers % historicalRatio);

            balDisplay = `${fullSheets} <span class="text-muted fw-normal" style="font-size:9px;">A4</span>`;
            if (looseStickers > 0) balDisplay += ` <span class="badge bg-secondary ms-1" style="font-size:8px;">+${looseStickers} stk</span>`;
        }

        if(k==='sticker'&&db[k].labelStock){const typed=db[k].labelStock;bal=typed.blankSheets;balDisplay=`${typed.blankSheets} <span class="text-muted fw-normal" style="font-size:9px">A4</span><div class="text-muted mt-1" style="font-size:9px">Vanthen 650g: ${typed.loose.W650} · Cheruthen 650g: ${typed.loose.C650} · Cheruthen 300g: ${typed.loose.C300}</div>`;}

        let rQty = db[k].ratioQty || 1;
        let rUnit = db[k].ratioUnit || avg;
        if (Math.abs((rUnit / rQty) - avg) > 0.001) { rQty = 1; rUnit = avg; }

        let isRecording = db[k].recordStartTime ? true : false;
        let recBtn = isRecording
            ? `<button class="btn btn-danger py-0 px-1 blink-bg border-0 shadow-sm d-flex align-items-center justify-content-center" style="font-size:9px; border-radius:4px; font-weight:800; height:22px; width:35px;" onclick="stopRecording('${k}')"><i class="fas fa-stop"></i></button>`
            : `<button class="btn btn-outline-secondary py-0 px-1 d-flex align-items-center justify-content-center" style="font-size:9px; border-radius:4px; font-weight:800; height:22px; width:35px;" onclick="startRecording('${k}')"><i class="fas fa-circle text-danger"></i></button>`;

        let editStockBtn = `<button class="btn btn-sm btn-light border-0 py-0 px-1 text-primary shadow-sm" style="font-size:10px; border-radius:4px; height:20px; width:24px;" onclick="editSingleStock('${k}', '${itemObj.name}', '${itemObj.unit}')" title="Update Stock"><i class="fas fa-edit"></i></button>`;

        if(k==='sticker'&&db[k].labelStock)editStockBtn=`<button class="btn btn-sm btn-light border-0 py-0 px-1 text-primary" style="font-size:10px" onclick="KafakProductLabels.editStock()" title="Update sticker stock"><i class="fas fa-edit"></i></button>`;

        let startDateHtml = isStarted
            ? `<span title="Since: ${KafakDates.format(db[k].start)}">St: ${KafakDates.format(db[k].start,true)}</span>`
            : `<span class="text-danger fw-bold"><i class="fas fa-pause-circle"></i> Not Started</span>`;

        let trackerHtml = `
        <div class="d-flex justify-content-between align-items-center bg-white p-1 px-2 rounded border border-primary border-opacity-25 shadow-sm mb-2 mt-1" style="cursor:pointer; transition: 0.2s;" onclick="editLiveCount('${k}', '${itemObj.name}', ${baseCount}, ${liveCount})" onmouseover="this.style.background='#f0f9ff'" onmouseout="this.style.background='#ffffff'" title="Click to Edit Tracked Count">
            <div class="text-primary fw-bold d-flex align-items-center" style="font-size:10px;">
                <i class="fas fa-check-circle text-success me-1"></i> Done: <span class="fs-6 text-dark ms-1">${liveCount}</span> <span class="text-muted fw-normal ms-1" style="font-size:8px;">${itemObj.trkLbl}</span>
                
                <button onclick="event.stopPropagation(); showInventoryDetails('${k}', '${itemObj.name}', ${liveCount}, ${countOffset})" class="btn btn-sm btn-white border border-primary border-opacity-25 py-0 px-1 ms-2 shadow-sm text-primary" style="font-size:9px; border-radius:4px;" title="View Order List"><i class="fas fa-list"></i></button>
            </div>
            <div class="badge bg-light text-primary border border-primary border-opacity-25 shadow-sm" style="font-size:8px;"><i class="fas fa-edit"></i></div>
        </div>
        `;

        let inputHtml = `
            <div class="d-flex justify-content-between align-items-center mt-1 pt-2 border-top border-secondary border-opacity-10">
                <div class="input-group input-group-sm shadow-sm" style="border-radius:4px; overflow:hidden; flex-wrap: nowrap; width:calc(100% - 40px);" title="Calculated Formula (Read Only)">
                    <input type="number" id="ratio-qty-${k}" class="form-control p-0 text-center fw-bold border-secondary border-opacity-25 shadow-none bg-light text-muted" style="font-size:10px; width:30px;" value="${rQty}" readonly>
                    <span class="input-group-text p-0 bg-light text-muted border-secondary border-opacity-25 d-flex justify-content-center" style="font-size:8px; font-weight:700; width:35px;">${itemObj.trkLbl}=</span>
                    <input type="number" id="ratio-unit-${k}" class="form-control p-0 text-center fw-bold text-success border-secondary border-opacity-25 shadow-none bg-light" style="font-size:10px; width:35px;" value="${rUnit}" readonly>
                </div>
                ${recBtn}
            </div>
        `;

        let colClass = isInk ? "col-12 col-md-6" : "col-6 col-md-6 col-lg-6";
        let cardBg = isRecording ? "bg-danger bg-opacity-10 border-danger" : "bg-light border-secondary border-opacity-25";

        return `
        <div class="${colClass}">
            <div class="inv-card p-2 border rounded-3 ${cardBg} position-relative shadow-sm d-flex flex-column h-100">
                <div class="d-flex justify-content-between align-items-center mb-1">
                    <span class="fw-bold text-secondary text-truncate" style="font-size:10px;"><i class="fas ${itemObj.icon} text-${itemObj.color} me-1"></i> ${itemObj.name}</span>
                    ${editStockBtn}
                </div>
                <div class="fw-bolder text-${bal <= (db[k].total * 0.1) ? 'danger' : 'dark'} mb-1" style="font-size:14px; line-height:1.2;">
                    ${balDisplay}
                </div>
                <div class="progress mb-1" style="height: 4px; border-radius:4px;">
                    <div class="progress-bar bg-${alertClass}" style="width: ${pct}%;"></div>
                </div>
                <div class="d-flex justify-content-between text-muted flex-grow-1 mb-1" style="font-size:8px;">
                    ${startDateHtml}
                    <span class="fw-bold text-dark">Use: ${actualUsed.toFixed(dec)}</span>
                </div>
                ${trackerHtml}
                ${inputHtml}
            </div>
        </div>`;
    };

    let collapseClass = isExpanded ? 'collapse show' : 'collapse';
    let iconClass = isExpanded ? 'fa-chevron-up' : 'fa-chevron-down';

    let html = `
    <div id="live-stock-box" class="mb-4 bg-white border border-secondary border-opacity-25 rounded-4 shadow-sm" style="font-family: Arial, sans-serif; overflow:hidden;">
        <div class="d-flex justify-content-between align-items-center p-3" style="background:#f8fafc;">
            <div class="d-flex align-items-center flex-grow-1" style="cursor:pointer; height: 100%;" data-bs-toggle="collapse" data-bs-target="#inventoryCollapse" onclick="toggleInvCollapseIcon()">
                <h6 class="fw-bold text-dark m-0" style="font-size:14px;"><i class="fas fa-boxes text-primary me-2"></i> Live Inventory Tracker</h6>
            </div>
            <div class="d-flex align-items-center">
                <div style="cursor:pointer; padding:5px;" data-bs-toggle="collapse" data-bs-target="#inventoryCollapse" onclick="toggleInvCollapseIcon()">
                    <i class="fas ${iconClass} text-muted transition-icon" id="inv-collapse-icon"></i>
                </div>
            </div>
        </div>
        <div id="inventoryCollapse" class="${collapseClass}"><div class="p-3 border-top"><div class="row g-2">`;

    for (let k in standardItems) html += buildCard(k, standardItems[k], false);
    html += `<div class="col-12 mt-3"><div class="inv-card p-3 border border-secondary border-opacity-25 rounded-4 bg-light shadow-sm"><h6 class="fw-bold text-dark mb-3" style="font-size:13px;"><i class="fas fa-print text-primary me-2"></i> Print Ink (CMYK)</h6><div class="row g-2">`;
    for (let k in inkItems) html += buildCard(k, inkItems[k], true);

    html += `</div></div></div></div></div></div>`;
    return html;
};

// 🔥 SHOW INVENTORY USAGE LIST (FIXED HEADER UI)
window.showInventoryDetails = function (key, itemName, totalCount, offsetCount) {
    let details = window.inventoryDetailsMap[key] || [];

    // തീയതി വെച്ച് സോർട്ട് ചെയ്യുന്നു (ഏറ്റവും പുതിയത് ആദ്യം)
    details.sort((a, b) => b.date - a.date);

    let safeTotal = totalCount || 0;
    let safeOffset = offsetCount || 0;

    // Offset സ്റ്റൈൽ
    let offsetDisplay = safeOffset > 0 ? `+${safeOffset}` : safeOffset;
    let offsetColor = safeOffset > 0 ? '#10b981' : (safeOffset < 0 ? '#ef4444' : '#64748b');

    let rows = details.map(d => {
        let dateStr = KafakDates.format(new Date(d.date),true);
        return `
        <tr class="align-middle" style="font-size:11px;">
            <td class="text-start">${dateStr}<br><span class="text-muted" style="font-size:8px;">${d.oid}</span></td>
            <td class="text-start fw-bold">${d.name}<br><span class="text-muted fw-normal" style="font-size:9px;">${d.phone}</span></td>
            <td class="text-center fw-bold text-primary">${d.qty}</td>
            <td class="text-center">
                <button onclick="excludeFromInventory('${key}', '${d.oid}', '${itemName}', ${safeTotal}, ${safeOffset})" class="btn btn-sm btn-outline-danger py-0 px-2 shadow-sm" style="font-size:9px; border-radius:4px;" title="Remove from Count"><i class="fas fa-times"></i></button>
            </td>
        </tr>`;
    }).join('');

    if (rows === '') rows = '<tr><td colspan="4" class="text-center text-muted py-4">No records found since start date.</td></tr>';

    // 🔥 ടൈറ്റിലും കണ്ടന്റും ഒന്നിച്ച് ഒരൊറ്റ HTML ആയി കൊടുക്കുന്നു
    let fullHtml = `
    <div class="d-flex justify-content-between align-items-center w-100 mb-3 pb-3" style="border-bottom: 2px dashed #e2e8f0;">
        <div style="font-size:16px; font-weight:800; color:#1e293b; text-align:left;">
            <i class="fas fa-clipboard-list text-primary me-2"></i> ${itemName} Uses
        </div>
        <div class="text-end" style="background:#f8fafc; padding:6px 12px; border-radius:10px; border:1px solid #cbd5e1; box-shadow:0 2px 4px rgba(0,0,0,0.02);">
            <div style="font-size:15px; font-weight:900; color:#2563eb; line-height:1.2;">Total: ${safeTotal}</div>
            <div style="font-size:10px; font-weight:800; color:${offsetColor}; text-transform:uppercase; margin-top:2px;">Offset: ${offsetDisplay}</div>
        </div>
    </div>

    <div class="alert alert-warning p-2 text-start mb-3 shadow-sm border-warning border-opacity-50" style="font-size:10px; background:#fff3cd; color:#856404;">
        <i class="fas fa-info-circle me-1"></i> ഇതിൽ നിന്നും നിങ്ങൾ <b>Remove (<i class="fas fa-times"></i>)</b> അടിക്കുന്ന ഓർഡറുകൾ ഈ കൗണ്ടിൽ നിന്നും എന്നന്നേക്കുമായി ഒഴിവാക്കപ്പെടുന്നതായിരിക്കും.
    </div>
    
    <div class="table-responsive" style="max-height:50vh; overflow-y:auto; border-radius:8px; border:1px solid #dee2e6;">
        <table class="table table-sm table-hover mb-0">
            <thead class="bg-light sticky-top" style="font-size:10px; text-transform:uppercase; box-shadow:0 1px 2px rgba(0,0,0,0.05);">
                <tr>
                    <th class="text-start ps-2">Date</th>
                    <th class="text-start">Customer</th>
                    <th class="text-center">Qty</th>
                    <th class="text-center">Remove</th>
                </tr>
            </thead>
            <tbody>${rows}</tbody>
        </table>
    </div>`;

    Swal.fire({
        html: fullHtml, // ടൈറ്റിൽ ഒഴിവാക്കി എല്ലാം ഇതിൽ കൊടുത്തു
        width: '95%',
        padding: '1em 0.5em',
        showConfirmButton: false,
        showCloseButton: true,
        customClass: { popup: 'rounded-4 ios-popup' }
    });
};

// 🔥 EXCLUDE ORDER ഫംഗ്ഷനിലും പരാമീറ്ററുകൾ അപ്ഡേറ്റ് ചെയ്യുന്നു
window.excludeFromInventory = function (key, oid, itemName, safeTotal, safeOffset) {
    Swal.fire({
        title: 'Remove from count?',
        html: `ഈ ഓർഡറിനെ <b>${itemName}</b> കൗണ്ടിൽ നിന്നും സ്ഥിരമായി ഒഴിവാക്കണോ? <br><br><span style="font-size:11px; color:#dc3545;">(ഓർഡർ ഡിലീറ്റ് ആവില്ല, പകരം ഇതിലെ എണ്ണത്തിൽ നിന്നും മാത്രം കുറയും)</span>`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Yes, Remove',
        confirmButtonColor: '#dc3545'
    }).then(res => {
        if (res.isConfirmed) {
            let db = window.globalInventoryDB;
            if (!db[key].excludedOids) db[key].excludedOids = [];

            if (!db[key].excludedOids.includes(oid)) {
                db[key].excludedOids.push(oid);

                Swal.fire({ title: 'Removing...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

                adminServiceFetch(scriptURL, {
                    method: 'POST',
                    body: JSON.stringify({ action: 'saveInventory', inventory: db })
                }).then(r => r.json()).then(r => {
                    if (r.result === 'success') {
                        window.globalInventoryDB = db;
                        renderLiveStockTracker();
                        if (typeof updatePrintPrediction === 'function') updatePrintPrediction();

                        Swal.fire({ icon: 'success', title: 'Removed!', timer: 1000, showConfirmButton: false });

                        // 🔥 പോപ്പപ്പ് വീണ്ടും തുറക്കുമ്പോൾ പുതിയ കൗണ്ട് വരാൻ വേണ്ടി (Total - 1)
                        setTimeout(() => { showInventoryDetails(key, itemName, safeTotal - 1, safeOffset); }, 1000);
                    } else {
                        Swal.fire('Error', 'Failed to remove', 'error');
                    }
                }).catch(e => {
                    Swal.fire('Error', 'Network connection failed', 'error');
                });
            }
        }
    });
};

// 🔥 SMART LIVE COUNT EDITOR (Updates both Live Tracker & Print Drawer)
window.editLiveCount = function (key, name, baseCount, currentLive) {
    let db = window.globalInventoryDB;
    if (!db || !db[key]) return;

    Swal.fire({
        title: `<span style="font-size: 18px;">Tracked ${name}</span>`,
        html: `
            <div class="mb-3 mt-2 text-start">
                <label class="form-label text-muted fw-bold" style="font-size:12px;">Update Tracked Count (System + Manual):</label>
                <input type="number" id="manual-live-count" class="form-control form-control-lg text-center fw-bold text-primary" value="${currentLive}">
            </div>
            <div class="alert alert-warning text-start p-2 border border-warning border-opacity-50 shadow-sm" style="font-size:11px; line-height:1.4; background-color:#fff3cd; color:#856404;">
                <i class="fas fa-lightbulb me-1 text-warning"></i> <b>ശ്രദ്ധിക്കുക:</b> ഇവിടെ നിങ്ങൾ എണ്ണം മാറ്റിയാൽ, അതിനനുസരിച്ച് നിങ്ങളുടെ മെയിൻ സ്റ്റോക്കിൽ നിന്നും (Total Balance) തനിയെ കുറയുകയോ കൂടുകയോ ചെയ്യുന്നതായിരിക്കും. സിസ്റ്റത്തിന് പുറത്തുകൂടി ഉപയോഗിച്ചവ ഇവിടെ ചേർക്കാവുന്നതാണ്.
            </div>
        `,
        showCancelButton: true,
        confirmButtonText: '<i class="fas fa-save me-1"></i> Save',
        confirmButtonColor: '#0d6efd',
        cancelButtonColor: '#6c757d',
        preConfirm: () => {
            let val = document.getElementById('manual-live-count').value;
            return val === '' ? currentLive : parseFloat(val);
        }
    }).then((result) => {
        if (result.isConfirmed) {
            let newTotal = result.value;
            // പുതിയ Offset കണ്ടുപിടിക്കുന്നു
            db[key].countOffset = newTotal - baseCount;

            // ലോഡിങ് കാണിക്കുന്നു
            Swal.fire({
                title: 'Saving...',
                allowOutsideClick: false,
                didOpen: () => { Swal.showLoading(); }
            });

            // സെർവറിലേക്ക് സേവ് ചെയ്യുന്നു
            adminServiceFetch(scriptURL, {
                method: 'POST',
                body: JSON.stringify({ action: 'saveInventory', inventory: db })
            }).then(res => res.json()).then(res => {
                if (res.result === 'success') {
                    Swal.fire({ icon: 'success', title: 'Saved!', timer: 1000, showConfirmButton: false });

                    // രണ്ടിടത്തും തൽക്ഷണം മാറ്റങ്ങൾ വരാൻ
                    if (typeof renderLiveStockTracker === 'function') renderLiveStockTracker();
                    if (typeof updatePrintPrediction === 'function') updatePrintPrediction();
                } else {
                    Swal.fire('Error', 'Failed to save updates', 'error');
                }
            }).catch(e => {
                console.log(e);
                Swal.fire('Error', 'Network issue. Try again.', 'error');
            });
        }
    });
};
// Collapse ഐക്കൺ മാറാൻ
window.toggleInvCollapseIcon = function () {
    setTimeout(() => {
        let icon = $('#inv-collapse-icon');
        if ($('#inventoryCollapse').hasClass('show')) {
            icon.removeClass('fa-chevron-down').addClass('fa-chevron-up');
        } else {
            icon.removeClass('fa-chevron-up').addClass('fa-chevron-down');
        }
    }, 50);
};

// റെൻഡർ ചെയ്യുമ്പോൾ Collapse സ്റ്റേറ്റ് നിലനിർത്താൻ
window.renderLiveStockTracker = async function () {
    if(businessApi){
        try{window.businessInventoryUsage=await loadBusinessInventoryUsage();}
        catch(error){showToast('error',error.message);return;}
    }
    let isExpanded = $('#inventoryCollapse').hasClass('show');
    let html = window.getLiveStockHtml(isExpanded);
    if ($('#live-stock-box').length > 0) {
        $('#live-stock-box').replaceWith(html);
    } else {
        $(html).insertBefore('#tx-details-area');
    }
};

// 🔥 SMART INDIVIDUAL STOCK UPDATE MODAL (With Empty Start Date Support)
window.editSingleStock = function (key, itemName, unit) {
    if (!window.isInventoryLoaded || !window.globalInventoryDB) return;

    let db = window.globalInventoryDB;
    let itemData = db[key] || { total: 0, start: "", exempt: 0 };

    // Start date illengil blank aayi kanikkum
    let startVal = itemData.start ? itemData.start.slice(0, 16) : "";
    let totalVal = itemData.total || 0;
    let exemptVal = itemData.exempt || 0;

    let extraHtml = '';

    if (key === 'honey') {
        let calculatedMRP = typeof getDefaultMRP === 'function' ? getDefaultMRP() : '750';
        let savedBatch = db.honey.batch || localStorage.getItem('label_batch') || 'HN26PTT03';
        let savedMrp = db.honey.mrp || localStorage.getItem('label_mrp') || calculatedMRP;

        extraHtml = `
            <div class="row g-2 mt-3 pt-3 border-top border-warning border-opacity-50">
                <div class="col-6">
                    <label class="text-warning fw-bold" style="font-size:9px;"><i class="fas fa-tag"></i> BATCH NUMBER</label>
                    <input type="text" id="single-batch" class="form-control form-control-sm text-dark fw-bold border-warning text-uppercase" value="${savedBatch}">
                </div>
                <div class="col-6">
                    <label class="text-warning fw-bold" style="font-size:9px;"><i class="fas fa-rupee-sign"></i> MRP (₹)</label>
                    <input type="number" id="single-mrp" class="form-control form-control-sm text-dark fw-bold border-warning" value="${savedMrp}">
                </div>
            </div>`;
    }

    Swal.fire({
        title: `<div style="font-size:16px; font-weight:800; color:#1e293b; text-align:left;">📦 Update ${itemName}</div>`,
        html: `
        <div class="text-start">
            <div class="alert alert-info p-2 mb-3" style="font-size:10px; line-height:1.4;">
                <b>💡 Tip:</b> ഈ ഐറ്റം ഉപയോഗിച്ചു തുടങ്ങിയിട്ടില്ലെങ്കിൽ 'Start Date' മായ്ച്ചു കളയുക (Leave Blank).
            </div>
            <div class="mb-3">
                <label class="text-muted fw-bold" style="font-size:10px; text-transform:uppercase;">Total Stock (${unit})</label>
                <input type="number" step="0.01" id="single-total" class="form-control fw-bold border-primary border-opacity-50 fs-4 text-primary" value="${totalVal}">
            </div>
            <div class="row g-2">
                <div class="col-12">
                    <label class="text-muted fw-bold" style="font-size:10px; text-transform:uppercase;">Start Date (Leave empty if not started)</label>
                    <input type="datetime-local" id="single-start" class="form-control text-secondary fw-bold" value="${startVal}">
                </div>
                <div class="col-12 mt-3">
                    <label class="text-danger fw-bold" style="font-size:10px; text-transform:uppercase;"><i class="fas fa-minus-circle"></i> Old Stock Used (${unit})</label>
                    <input type="number" step="0.01" id="single-exempt" class="form-control border-danger border-opacity-50 text-danger fw-bold fs-5" value="${exemptVal}">
                </div>
            </div>
            ${extraHtml}
        </div>`,
        showCancelButton: true,
        confirmButtonText: 'Save to Server',
        confirmButtonColor: '#0d6efd',
        customClass: { popup: 'rounded-4' },
        preConfirm: () => {
            let newTotal = parseFloat(document.getElementById('single-total').value) || 0;
            let newStart = document.getElementById('single-start').value; // Can be empty string ""
            let newExempt = parseFloat(document.getElementById('single-exempt').value) || 0;

            db[key] = { ...db[key], total: newTotal, start: newStart, exempt: newExempt };

            if (key === 'honey') {
                let newBatch = document.getElementById('single-batch').value.toUpperCase();
                let newMrp = document.getElementById('single-mrp').value;
                db.honey.batch = newBatch;
                db.honey.mrp = newMrp;
                localStorage.setItem('label_batch', newBatch);
                localStorage.setItem('label_mrp', newMrp);
            }

            Swal.fire({ title: 'Saving...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
            return adminServiceFetch(scriptURL, {
                method: 'POST',
                body: JSON.stringify({ action: 'saveInventory', inventory: db })
            }).then(res => res.json()).then(res => {
                if (res.result === 'success') {
                    window.globalInventoryDB = db;
                    Swal.fire({ icon: 'success', title: 'Saved!', timer: 1500, showConfirmButton: false });
                    renderLiveStockTracker();
                } else {
                    Swal.fire('Error', 'Failed to save', 'error');
                }
            });
        }
    });
};

// 🔥 SMART MRP CALCULATOR (From Settings Sheet)
window.getDefaultMRP = function () {
    let basePrice = 650;
    let courierCharge = 80; // Default 60 (Base) + 20 (Margin)
    try {
        if (typeof courierRates !== 'undefined') {
            // 1 കുപ്പിയുടെ യഥാർത്ഥ വില എടുക്കുന്നു
            if (courierRates.prices && courierRates.prices["1"]) {
                basePrice = parseInt(courierRates.prices["1"]);
            }
            // കേരളം DTDC യുടെ 1 കുപ്പിയുടെ ചാർജ് എടുക്കുന്നു (ഇതിൽ Margin ഉൾപ്പെട്ടിട്ടുണ്ട്)
            let zoneData = courierRates["KERALA DTDC"] || courierRates["KERALA DEFAULT"] || courierRates["KERALA"];
            if (zoneData && zoneData["1"]) {
                courierCharge = parseInt(zoneData["1"]);
            }
        }
    } catch (e) { }

    // (Bottle Price + Courier Charge & Margin + 20 Extra)
    return basePrice + courierCharge + 20;
};

// 🔥 SMART STICKER EDIT FUNCTION (Edits exactly what you see!)
window.editStickerStock = async function(type,currentValue,ratio){
 const result=await Swal.fire({title:type==='sheets'?'Remaining blank A4 sheets':'Remaining loose stickers',input:'number',inputValue:currentValue,inputAttributes:{min:0,step:1},text:'1 A4 sheet = 5 stickers. Enter the amount you have now.',showCancelButton:true,confirmButtonText:'Save',inputValidator:value=>value.trim()===''||!Number.isSafeInteger(Number(value))||Number(value)<0?'Enter a non-negative whole number':undefined});
 if(!result.isConfirmed)return;
 try{
  Swal.fire({title:'Saving...',allowOutsideClick:false,didOpen:()=>Swal.showLoading()});
  const response=await adminServiceFetch(scriptURL,{method:'POST',body:JSON.stringify({action:'adjustStickerStock',type,count:Number(result.value)})});const saved=await response.json();if(saved.result!=='success')throw Error(saved.error||'Stock was not saved');
  window.globalInventoryDB.sticker=saved.sticker;
  await updatePrintPrediction();if(typeof renderLiveStockTracker==='function')renderLiveStockTracker();
  Swal.fire({icon:'success',title:'Stock saved',timer:1200,showConfirmButton:false});
 }catch(e){Swal.fire('Unable to save',e.message,'error');}
};

// 🔥 NEW: BULK AUTO-COMPLETE (3 Days Old Orders - No Manual Selection needed)
window.bulkCompleteOrders = function (tabType) {
    let pendingUpdates = JSON.parse(localStorage.getItem('pendingUpdates') || "[]");
    let ordersToUpdate = [];
    let today = new Date();
    today.setHours(0, 0, 0, 0); // കൃത്യമായ ദിവസത്തിന്റെ കണക്ക് കിട്ടാൻ

    allOrders.forEach(o => {
        let local = pendingUpdates.find(u => u.oid === o.orderid && u.action !== 'meta' && u.action !== 'paidNum' && u.action !== 'phones' && u.action !== 'tracking');
        let status = (local && local.status) ? local.status : (o.Status || 'Pending');

        let localMeta = pendingUpdates.find(u => u.oid === o.orderid && u.action === 'meta' && u.meta !== undefined);
        let metaStr = String((localMeta && localMeta.meta !== undefined) ? localMeta.meta : (o.adminMeta || ''));

        if (status === 'Dispatched') {
            let isTracked = (o.tracking || metaStr.includes('T'));

            if ((tabType === 'disp_new' && !isTracked) || (tabType === 'disp_tracked' && isTracked)) {

                let dDateRaw = (local && status === 'Dispatched' && local.actionDate) ? local.actionDate : (o['Dispatched Date'] || o.timestamp);

                if (dDateRaw) {
                    let dDate = new Date(dDateRaw);
                    if (isNaN(dDate.getTime()) && typeof parseOrderDate === 'function') {
                        dDate = parseOrderDate(dDateRaw);
                    }
                    dDate.setHours(0, 0, 0, 0);

                    // 🔥 3 ദിവസം പഴക്കമുണ്ടോ എന്ന് നോക്കുന്നു
                    let diffDays = Math.floor((today - dDate) / (1000 * 60 * 60 * 24));

                    if (diffDays >= 3) {
                        ordersToUpdate.push({
                            action: 'updateStatus',
                            oid: o.orderid,
                            status: 'Completed',
                            oldStatus: 'Dispatched',
                            actionDate: new Date().toISOString()
                        });
                    }
                }
            }
        }
    });

    if (ordersToUpdate.length === 0) {
        Swal.fire({
            icon: 'info',
            title: 'No Orders Found',
            text: 'There are no orders older than 3 days in this section.',
            timer: 2000,
            showConfirmButton: false
        });
        return;
    }

    Swal.fire({
        title: `Complete ${ordersToUpdate.length} Orders?`,
        text: `This will move ${ordersToUpdate.length} orders older than 3 days to Completed status. You can undo this from the Sync Queue.`,
        icon: 'question',
        showCancelButton: true,
        confirmButtonColor: '#198754',
        cancelButtonColor: '#6c757d',
        confirmButtonText: 'Yes, Complete All'
    }).then((result) => {
        if (result.isConfirmed) {
            ordersToUpdate.forEach(newU => {
                let existingIdx = pendingUpdates.findIndex(u => u.oid === newU.oid && u.action !== 'meta' && u.action !== 'paidNum');

                let updateObjParams = {
                    oid: newU.oid,
                    action: 'status',
                    status: newU.status,
                    oldStatus: newU.oldStatus,
                    time: new Date().getTime(),
                    actionDate: newU.actionDate
                };

                if (existingIdx !== -1) pendingUpdates[existingIdx] = updateObjParams;
                else pendingUpdates.push(updateObjParams);

                // Update Local Cache to reflect immediately
                let oIdx = allOrders.findIndex(x => x.orderid === newU.oid);
                if (oIdx > -1) {
                    allOrders[oIdx].Status = 'Completed';
                    if (!allOrders[oIdx]['Delivered Date']) allOrders[oIdx]['Delivered Date'] = newU.actionDate;
                }
            });

            localStorage.setItem('pendingUpdates', JSON.stringify(pendingUpdates));
            localStorage.setItem('allOrdersCache', JSON.stringify(allOrders));

            renderSyncList();
            updateSyncButtonUI();

            let searchInput = document.getElementById('searchInput');
            if (searchInput && searchInput.value.trim() !== "") filterOrders();
            else filterOrders(false);

            Swal.fire({
                icon: 'success',
                title: 'Moved to Sync Queue',
                text: `${ordersToUpdate.length} orders marked as Completed.`,
                timer: 1500,
                showConfirmButton: false
            });
        }
    });
};

// 🔥 NEW: Revert Completed Order back to Dispatched (Safe Logic)
window.revertCompletedOrder = function (oid) {
    let order = allOrders.find(o => o.orderid === oid);
    if (!order) return;

    let metaStr = String(order.adminMeta || '');
    let isTracked = (order.tracking || metaStr.includes('T'));
    let targetTab = isTracked ? 'Tracked' : 'Dispatched (New)';

    Swal.fire({
        title: 'Revert Status?',
        html: `ഈ ഓർഡർ തിരികെ <b>${targetTab}</b> ടാബിലേക്ക് മാറ്റണോ?<br><span style="font-size:11px; color:#666;">(Delivered തീയതി മായ്ച്ചു കളയേണ്ടതില്ല, അടുത്ത തവണ മാറ്റുമ്പോൾ പുതിയ തീയതി വന്നോളും)</span>`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#ff9800',
        cancelButtonColor: '#6c757d',
        confirmButtonText: 'Yes, Revert'
    }).then((result) => {
        if (result.isConfirmed) {
            // Dispatched സ്റ്റാറ്റസിലേക്ക് മാറ്റുന്നു. പഴയ ഡെലിവറി ഡേറ്റ് മാറ്റുന്നില്ല (അതവിടെ തന്നെ കിടക്കും).
            updateOrder(oid, 'Dispatched', null, true);

            showToast('success', `Moved to ${targetTab} Tab!`);

            // Search വിൻഡോയിൽ ആണെങ്കിൽ അത് റീഫ്രഷ് ചെയ്യുന്നു
            let searchInput = document.getElementById('searchInput');
            if (searchInput && searchInput.value.trim() !== "") {
                setTimeout(() => filterOrders(), 300);
            }
        }
    });
};

// 🔥 GLOBAL STATE FILTER LOGIC
window.activeStateFilter = null;
window.toggleStateFilter = function (stateLabel) {
    // ഓൺ ആയിരിക്കുന്നതിൽ തന്നെ വീണ്ടും ക്ലിക്ക് ചെയ്താൽ ഫിൽറ്റർ ഓഫ് ആകും
    if (window.activeStateFilter === stateLabel) {
        window.activeStateFilter = null;
    } else {
        window.activeStateFilter = stateLabel; // അല്ലെങ്കിൽ പുതിയത് ഓൺ ആകും
    }

    // ഫിൽറ്റർ ചെയ്ത ശേഷം UI റീലോഡ് ചെയ്യുന്നു
    if (typeof renderTabs === 'function') {
        renderTabs(typeof allOrders !== 'undefined' ? allOrders : []);
    }
};

// 🔥 INSTANT STATUS CHANGE (With Auto-Move to New Tab & Meta Cleanup)
window.instantStatusChange = function (btnElement, oid, targetStatus) {
    let msg = targetStatus === 'Paid' ? 'Mark as Paid?' : `Move to ${targetStatus}?`;

    Swal.fire({
        text: msg, icon: 'question', showCancelButton: true,
        confirmButtonColor: '#000', cancelButtonColor: '#f2f2f2', confirmButtonText: 'Yes',
        customClass: { popup: 'ios-popup', title: 'ios-title', confirmButton: 'ios-btn', cancelButton: 'ios-btn-cancel' }
    }).then((result) => {
        if (result.isConfirmed) {

            let now = new Date();
            let y = now.getFullYear();
            let m = String(now.getMonth() + 1).padStart(2, '0');
            let d = String(now.getDate()).padStart(2, '0');
            let h = String(now.getHours()).padStart(2, '0');
            let min = String(now.getMinutes()).padStart(2, '0');
            let finalActionDate = now.toISOString();

            let order = allOrders.find(o => o.orderid === oid);
            let oldStatus = order ? order.Status : 'Pending';

            // 🔥 FIX 1: പഴയ കസ്റ്റമറുടെ അനാവശ്യ ടാഗുകൾ മായ്ച്ചു കളയുന്നു (P, S, T)
            let currentMeta = order ? String(order.adminMeta || '') : '';
            let cleanMeta = currentMeta;
            let metaCleaned = false;

            if (['Pending', 'Sent', 'pending', 'sent'].includes(oldStatus.toLowerCase()) && targetStatus === 'Paid') {
                if (currentMeta.includes('P') || currentMeta.includes('S') || currentMeta.includes('T')) {
                    cleanMeta = currentMeta.replace(/P_\d+/g, '').replace(/[PST]/g, '').replace(/\s+/g, ' ').trim();
                    metaCleaned = true;
                }
            }

            if (order && order.adminMeta && order.adminMeta.includes('DDelivery')) {
                order.provider = 'Direct';
                order.Courier_Provider = 'Direct';
                let match = order.adminMeta.match(/DDelivery([a-zA-Z]+)_(\d+)/);
                if (match) order.Courier_Charge = parseInt(match[2]);
            }

            let cardDiv = $(btnElement).closest('.col-12.col-md-12.col-lg-12');
            if (!cardDiv.length) cardDiv = $(btnElement).closest('.col-12');

            cardDiv.fadeOut(200, function () {
                $(this).remove();

                if (order) {
                    order.Status = targetStatus;
                    if (targetStatus === 'Paid') order.paidDate = finalActionDate;
                    if (targetStatus === 'Dispatched') order['Dispatched Date'] = finalActionDate;
                    if (metaCleaned) order.adminMeta = cleanMeta;
                }

                let updates = JSON.parse(localStorage.getItem('pendingUpdates') || "[]");
                updates.push({
                    oid: oid,
                    action: 'status',
                    status: targetStatus,
                    oldStatus: oldStatus,
                    actionDate: finalActionDate,
                    time: new Date().getTime(),
                    deleteRefund: false
                });

                if (metaCleaned) {
                    let metaIdx = updates.findIndex(u => u.oid === oid && u.action === 'meta' && u.provider === undefined);
                    if (metaIdx > -1) updates[metaIdx].meta = cleanMeta;
                    else updates.push({ oid: oid, action: 'meta', meta: cleanMeta, oldMeta: currentMeta, time: new Date().getTime() });
                }

                localStorage.setItem('pendingUpdates', JSON.stringify(updates));
                localStorage.setItem('allOrdersCache', JSON.stringify(allOrders));

                if (typeof updateSyncButtonUI === 'function') updateSyncButtonUI();
                filterOrders(false);
            });
        }
    });
};

// 🔥 UPDATED: SMART PHONE NUMBER FORMATTER (Supports Foreign & Indian numbers perfectly)
window.formatWAPhone = function (phone, ccInput) {
    if (!phone) return "";

    let numStr = String(phone).replace(/[^0-9]/g, ""); // നമ്പറുകൾ ഒഴികെ ബാക്കിയെല്ലാം ഒഴിവാക്കുന്നു
    if (numStr === "") return "";

    let cc = (ccInput !== undefined && ccInput !== null) ? String(ccInput).replace(/[^0-9]/g, "") : "91";

    // 1. കോഡ് ഇല്ലാതെ കൃത്യം 10 അക്കമാണെങ്കിൽ -> '91' ചേർക്കുന്നു
    if (numStr.length === 10) {
        return cc + numStr;
    }

    // 2. 10 ൽ കൂടുതലുണ്ടെങ്കിൽ (അതായത് കോഡ് ഓൾറെഡി ഉണ്ടെങ്കിൽ)
    if (numStr.length > 10) {
        if (numStr.startsWith("0")) { // 0 വെച്ചാണ് തുടങ്ങുന്നതെങ്കിൽ 0 കളയുന്നു
            numStr = numStr.substring(1);
            if (numStr.length === 10) return cc + numStr;
        }

        if (numStr.startsWith(cc)) { // കസ്റ്റമർ നൽകിയ നമ്പറിൽ ഓൾറെഡി കോഡ് (91) ഉണ്ടെങ്കിൽ
            return numStr;
        }

        // കസ്റ്റമർ നൽകിയ നമ്പറിൽ വേറെ ഏതെങ്കിലും രാജ്യത്തിന്റെ കോഡ് (ഉദാ: 971, 44) ഉണ്ടെങ്കിൽ അത് മാറ്റാതെ തന്നെ എടുക്കും.
        return numStr;
    }

    // 3. CC ബോക്സ് കാലിയാക്കി വെച്ചിട്ടുണ്ടെങ്കിൽ കസ്റ്റമർ നൽകിയ നമ്പർ അതുപോലെ എടുക്കാം
    if (cc === "") {
        return numStr;
    }

    // പത്തിൽ താഴെയാണെങ്കിലോ മറ്റോ ഡിഫോൾട്ട് ആയി കോഡ് ചേർക്കുന്നു
    return cc + numStr;
};


// 🔥 COMPLETE CHANGE COURIER FUNCTION (Handles Search UI Update & Undo)
window.changeCourier = async function (oid, newProvider) {
    if (newProvider === 'Direct') {
        openDirectDeliveryPopup(oid);
        return;
    }

    let order = allOrders.find(o => o.orderid === oid);
    if (!order) return;

    let updates = JSON.parse(localStorage.getItem('pendingUpdates') || "[]");
    let existingIdx = updates.findIndex(u => u.oid === oid && u.action === 'meta' && u.hasOwnProperty('provider'));

    let oldProvider = existingIdx > -1 ? updates[existingIdx].oldProvider : (order.provider || order.Courier_Provider);
    let oldCharge = existingIdx > -1 ? updates[existingIdx].oldCharge : order.Courier_Charge;
    let oldTotal = existingIdx > -1 ? updates[existingIdx].oldTotal : (order.Grand_Total || order.grandTotal);
    let oldMeta = existingIdx > -1 ? updates[existingIdx].oldMeta : String(order.adminMeta || '');

    let qty = parseInt(order.quantity) || 1;
    let newCharge = (typeof getCourierRate === 'function') ? getCourierRate(order.state, newProvider, qty) : 0;
    let standardPrice = (typeof courierRates !== 'undefined' && courierRates.prices && courierRates.prices[qty]) ? Number(courierRates.prices[qty]) : (qty * 650);
    let newTotal = standardPrice + newCharge;
    if (window.KAFAK_BACKEND === 'business' && newProvider !== oldProvider) {
        try {
            const quote = await new KafakBusinessApi().request('/admin/courier-quote?' + new URLSearchParams({oid, provider: newProvider}));
            newCharge = quote.courierAmount;
            newTotal = quote.total;
        } catch (error) {
            Swal.fire({icon:'error', title:'Courier not changed', text:error.message});
            filterOrders(false);
            return;
        }
    }

    let newMeta = oldMeta.replace(/DDelivery[a-zA-Z]+_\d+/g, '').trim();

    if (newProvider === oldProvider) {
        if (existingIdx > -1) updates.splice(existingIdx, 1);
        order.provider = oldProvider;
        order.Courier_Provider = oldProvider;
        order.Courier_Charge = oldCharge;
        order.Grand_Total = oldTotal;
        order.grandTotal = oldTotal;
        order.adminMeta = oldMeta;
    } else {
        order.provider = newProvider;
        order.Courier_Provider = newProvider;
        order.Courier_Charge = newCharge;
        order.Grand_Total = newTotal;
        order.grandTotal = newTotal;
        order.adminMeta = newMeta;

        if (existingIdx > -1) {
            updates[existingIdx].provider = newProvider;
            updates[existingIdx].charge = newCharge;
            updates[existingIdx].total = newTotal;
            updates[existingIdx].meta = newMeta;
        } else {
            updates.push({ oid: oid, action: 'meta', provider: newProvider, charge: newCharge, total: newTotal, meta: newMeta, oldProvider: oldProvider, oldCharge: oldCharge, oldTotal: oldTotal, oldMeta: oldMeta, time: new Date().getTime() });
        }
    }

    localStorage.setItem('pendingUpdates', JSON.stringify(updates));
    localStorage.setItem('allOrdersCache', JSON.stringify(allOrders));

    if (typeof updateSyncButtonUI === 'function') updateSyncButtonUI();
    if (typeof renderTabs === 'function') filterOrders(false);

    // 🔥 FIX 1: Search Tab Refresh Fix
    if (document.getElementById('searchInput') && document.getElementById('searchInput').value.trim() !== '') {
        if (typeof filterOrders === 'function') filterOrders();
    }

    if (newProvider !== oldProvider) {
        Swal.fire({ icon: 'success', title: 'Courier Updated!', text: newProvider + ' Rate: ₹' + newCharge, toast: true, position: 'top-end', showConfirmButton: false, timer: 2000 });
    }
};

// 🔥 NEW HELPER: Toggle Direct Delivery Date Picker
window.toggleDDDatePicker = function (isChecked) {
    let container = document.getElementById('dd-date-container');
    let input = document.getElementById('dd-delivered-date');
    if (isChecked) {
        container.style.display = 'block';
        if (input && input._flatpickr) {
            input._flatpickr.setDate(new Date()); // ടിക്ക് ചെയ്യുമ്പോൾ ഓട്ടോമാറ്റിക് ആയി ഇപ്പോഴത്തെ സമയം വരും
        }
    } else {
        container.style.display = 'none';
    }
};

// 🔥 UPDATED: DIRECT DELIVERY POPUP (With Date Picker)
window.openDirectDeliveryPopup = async function (oid) {
    let deliveryOptions = null;
    if (businessApi) {
        try { deliveryOptions = await businessApi.request("/admin/sale-options"); }
        catch (error) { Swal.fire({icon:"error",title:"Delivery settings unavailable",text:error.message}); return; }
    }
    let order = allOrders.find(o => o.orderid === oid);
    if (!order) return;

    let updates = JSON.parse(localStorage.getItem('pendingUpdates') || "[]");
    let existingIdx = updates.findIndex(u => u.oid === oid && u.action === 'meta' && u.hasOwnProperty('provider'));

    let oldProvider = existingIdx > -1 ? updates[existingIdx].oldProvider : (order.provider || order.Courier_Provider);
    let oldCharge = existingIdx > -1 ? updates[existingIdx].oldCharge : order.Courier_Charge;
    let oldTotal = existingIdx > -1 ? updates[existingIdx].oldTotal : (order.Grand_Total || order.grandTotal);
    let oldMeta = existingIdx > -1 ? updates[existingIdx].oldMeta : String(order.adminMeta || '');

    let existingName = deliveryOptions ? (deliveryOptions.partners[0] || '') : 'Samad';
    let existingCharge = deliveryOptions ? String(deliveryOptions.directCharge) : '30';

    if (order.adminMeta && order.adminMeta.includes('DDelivery')) {
        let match = order.adminMeta.match(/DDelivery([a-zA-Z]+)_(\d+)/);
        if (match) {
            existingName = match[1];
            existingCharge = match[2];
        }
    }

    let currentStatus = String(order.Status || 'Pending').trim();
    let showDeliveryToggle = (currentStatus !== 'Delivered' && currentStatus !== 'Completed');

    // 🔥 UPDATED: Added Date Picker HTML
    let deliveryToggleHtml = showDeliveryToggle ? `
        <div class="mt-3 text-start bg-success bg-opacity-10 p-2 rounded border border-success border-opacity-25">
            <div class="form-check form-switch m-0 d-flex align-items-center">
                <input class="form-check-input bg-success border-success shadow-none" type="checkbox" id="dd-mark-delivered" style="cursor:pointer; transform: scale(1.1); margin-top:0;" onchange="window.toggleDDDatePicker(this.checked)">
                <label class="form-check-label small fw-bold text-success ms-2" for="dd-mark-delivered" style="cursor:pointer; padding-top:2px;">Mark as Delivered Instantly</label>
            </div>
            <div id="dd-date-container" style="display:none; margin-top: 10px; padding-top: 10px; border-top: 1px dashed #a7f3d0;">
                <label class="small text-success fw-bold mb-1" style="font-size:10px;">DELIVERY DATE & TIME</label>
                <div class="input-group input-group-sm">
                    <span class="input-group-text bg-white text-success border-success"><i class="fas fa-calendar-alt"></i></span>
                    <input type="text" id="dd-delivered-date" class="form-control form-control-sm border-success fw-bold bg-white text-dark" placeholder="Select Date & Time" readonly>
                </div>
            </div>
        </div>
    ` : '';

    Swal.fire({
        title: '🛵 Direct Delivery',
        html: `
            <div class="mb-3 text-start">
                <label class="small text-muted fw-bold">Select Partner</label>
                <select id="dd-partner-name" class="form-select border-warning shadow-sm fw-bold">
                    ${(deliveryOptions ? deliveryOptions.partners : ['Samad','Salam','Jazeela']).map(name => { const safe = String(name).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); return `<option value="${safe}" ${existingName === name ? 'selected' : ''}>${safe}</option>`; }).join('')}
                </select>
            </div>
            <div class="text-start">
                <label class="small text-muted fw-bold">Delivery Charge / Extra Profit (ex: 30)</label>
                <input type="number" id="dd-extra-amount" class="form-control border-warning shadow-sm fw-bold text-success" placeholder="eg: 30" value="${existingCharge}">
            </div>
            ${deliveryToggleHtml}
        `,
        showCancelButton: true,
        confirmButtonColor: '#0d6efd',
        confirmButtonText: '<i class="fas fa-list"></i> Add to Sync',
        didOpen: () => {
            // 🔥 NEW: Initialize Flatpickr for the date input
            let dateInput = document.getElementById('dd-delivered-date');
            if (dateInput) {
                flatpickr(dateInput, {
                    enableTime: true,
                    dateFormat: "Y-m-d H:i", // ബാക്കെൻഡിലേക്ക് സേവ് ചെയ്യാൻ
                    altInput: true,          // യൂസർക്ക് ഭംഗിയിൽ കാണാൻ
                    altFormat: "d M Y, h:i K",
                    defaultDate: new Date(),
                    theme: "material_blue",
                    time_24hr: false,
                    disableMobile: true
                });
            }
        },
        preConfirm: () => {
            let p = document.getElementById('dd-partner-name').value;
            let a = document.getElementById('dd-extra-amount').value;
            let dToggle = document.getElementById('dd-mark-delivered');
            let d = dToggle ? dToggle.checked : false;

            // 🔥 Fetch the custom date
            let delDate = null;
            if (d) {
                let dateInput = document.getElementById('dd-delivered-date');
                if (dateInput) delDate = dateInput.value;
            }

            if (!p || a === '' || !Number.isInteger(Number(a)) || Number(a) < 0) { Swal.showValidationMessage('Select a partner and enter a non-negative whole-rupee charge.'); return false; }
            return { name: p, charge: a, isDelivered: d, deliveredDate: delDate };
        }
    }).then((res) => {
        if (res.isConfirmed) {
            let pName = res.value.name;
            let charge = parseInt(res.value.charge) || 0;
            let isDelivered = res.value.isDelivered;
            let customDelDate = res.value.deliveredDate; // 🔥 NEW Custom Date
            let newProvider = 'Direct';
            let metaString = `DDelivery${pName}_${charge}`;

            let newMeta = oldMeta.replace(/DDelivery[a-zA-Z]+_\d+/g, '').trim();
            newMeta = (newMeta + ' ' + metaString).trim();

            let qty = parseInt(order.quantity) || 1;
            let standardPrice = (typeof courierRates !== 'undefined' && courierRates.prices && courierRates.prices[qty]) ? Number(courierRates.prices[qty]) : (qty * 650);
            if (window.KAFAK_BACKEND === 'business') {
                standardPrice = order.Product_Amount !== '' && order.Product_Amount != null ? Number(order.Product_Amount) : Number(oldTotal) - Number(oldCharge);
                if (!Number.isFinite(standardPrice) || standardPrice < 0) {
                    Swal.fire({icon:'error', title:'Delivery not changed', text:'The historical product amount must be corrected first.'});
                    return;
                }
            }
            let newTotal = Math.round((standardPrice + charge) * 100) / 100;

            let isCompleteRevert = (newProvider === oldProvider && newMeta === oldMeta);

            if (isCompleteRevert && !isDelivered) {
                if (existingIdx > -1) updates.splice(existingIdx, 1);

                order.provider = oldProvider;
                order.Courier_Provider = oldProvider;
                order.Courier_Charge = oldCharge;
                order.Grand_Total = oldTotal;
                order.grandTotal = oldTotal;
                order.adminMeta = oldMeta;
            } else {
                order.provider = newProvider;
                order.Courier_Provider = newProvider;
                order.Courier_Charge = charge;
                order.Grand_Total = newTotal;
                order.grandTotal = newTotal;
                order.adminMeta = newMeta;

                if (existingIdx > -1) {
                    updates[existingIdx].provider = newProvider;
                    updates[existingIdx].charge = charge;
                    updates[existingIdx].total = newTotal;
                    updates[existingIdx].meta = newMeta;
                } else {
                    updates.push({ oid: oid, action: 'meta', provider: newProvider, charge: charge, total: newTotal, meta: newMeta, oldProvider: oldProvider, oldCharge: oldCharge, oldTotal: oldTotal, oldMeta: oldMeta, time: new Date().getTime() });
                }

                if (isDelivered) {
                    order.Status = 'Delivered';

                    // 🔥 USE CUSTOM DATE OR FALLBACK TO NOW
                    let formattedDate = customDelDate;
                    if (!formattedDate) {
                        let now = new Date();
                        let y = now.getFullYear();
                        let m = String(now.getMonth() + 1).padStart(2, '0');
                        let d = String(now.getDate()).padStart(2, '0');
                        let h = String(now.getHours()).padStart(2, '0');
                        let min = String(now.getMinutes()).padStart(2, '0');
                        formattedDate = now.toISOString();
                    }

                    formattedDate = KafakDates.iso(formattedDate);
                    order['Delivered Date'] = formattedDate;

                    let statIdx = updates.findIndex(u => u.oid === oid && u.action === 'status');
                    if (statIdx > -1) {
                        updates[statIdx].status = 'Delivered';
                        updates[statIdx].actionDate = formattedDate;
                    } else {
                        updates.push({
                            oid: oid,
                            action: 'status',
                            status: 'Delivered',
                            actionDate: formattedDate,
                            oldStatus: currentStatus,
                            time: new Date().getTime()
                        });
                    }
                }
            }

            localStorage.setItem('pendingUpdates', JSON.stringify(updates));
            localStorage.setItem('allOrdersCache', JSON.stringify(allOrders));

            if (typeof updateSyncButtonUI === 'function') updateSyncButtonUI();
            if (typeof renderTabs === 'function') filterOrders(false);

            if (document.getElementById('searchInput') && document.getElementById('searchInput').value.trim() !== '') {
                if (typeof filterOrders === 'function') filterOrders();
            }

            if (!isCompleteRevert || isDelivered) {
                let msg = isDelivered ? 'Saved & Marked as Delivered!' : `Updated Total: ₹${newTotal}`;
                Swal.fire({ icon: 'success', title: 'Added to Sync List!', text: msg, toast: true, position: 'top-end', showConfirmButton: false, timer: 2500 });
            }
        } else {
            if (typeof renderTabs === 'function') filterOrders(false);
        }
    });
};

// 🔥 FIX 3: CLEANUP ORPHANED META TAGS & IMMEDIATE UI REFRESH
window.confirmUnprint = function (oid) {
    Swal.fire({
        title: 'Revert Status?',
        text: "This will remove the order from the printed list.",
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#f59e0b',
        confirmButtonText: 'Yes, Revert'
    }).then((result) => {
        if (result.isConfirmed) {
            let order = allOrders.find(o => o.orderid === oid);
            if (!order) return;

            let oldMeta = String(order.adminMeta || '');

            // 🔥 'P' എന്ന അക്ഷരവും 'P_Time' ഉം കൃത്യമായി മായ്ക്കുന്നു!
            let newMeta = oldMeta.replace(/P_\d+/g, '').replace(/P/g, '').replace(/\s+/g, ' ').trim();
            order.adminMeta = newMeta;

            let updates = JSON.parse(localStorage.getItem('pendingUpdates') || "[]");
            let metaIdx = updates.findIndex(u => u.oid === oid && u.action === 'meta' && u.provider === undefined);

            if (metaIdx > -1) {
                updates[metaIdx].meta = newMeta;
            } else {
                updates.push({ oid: oid, action: 'meta', meta: newMeta, oldMeta: oldMeta, time: new Date().getTime() });
            }

            localStorage.setItem('pendingUpdates', JSON.stringify(updates));
            localStorage.setItem('allOrdersCache', JSON.stringify(allOrders));

            if (typeof updateSyncButtonUI === 'function') updateSyncButtonUI();

            // 🔥 കാർഡ് സ്ക്രീനിൽ നിന്ന് തൽക്ഷണം മാറ്റാൻ
            let searchInput = document.getElementById('searchInput');
            if (searchInput && searchInput.value.trim() !== "") filterOrders();
            else filterOrders(false);

            Swal.fire({ icon: 'success', title: 'Reverted to Unprinted!', toast: true, position: 'top-end', showConfirmButton: false, timer: 2000 });
        }
    });
};

let originalPrintSingle = window.printSingle;
window.printSingle = function (index) {
    let order = allOrders[index];
    if (order) order.adminMeta = String(order.adminMeta || '').replace(/(^|\s)P?_\d+/g, '').replace(/\s+/g, ' ').trim();
    if (typeof originalPrintSingle === 'function') originalPrintSingle(index);
};

let originalUpdateAdminMeta = window.updateAdminMeta;
window.updateAdminMeta = function (oid, action, value) {
    let order = allOrders.find(o => o.orderid === oid);
    if (order) order.adminMeta = String(order.adminMeta || '').replace(/(^|\s)P?_\d+/g, '').replace(/\s+/g, ' ').trim();
    if (typeof originalUpdateAdminMeta === 'function') originalUpdateAdminMeta(oid, action, value);
};


// 🔥 OPEN WHATSAPP CHAT ONLY
window.openSimpleWA = function (index, btnElement, type = 'pending') {
    if (btnElement) highlightCard(btnElement);

    const d = allOrders[index];
    let phoneNum = "";

    const dropdown = document.getElementById(`wa-select-${type}-${index}`);
    let code = dropdown ? dropdown.value : '';

    if (code === 'W') phoneNum = d.whatsapp;
    else if (code === 'A') phoneNum = d.altphone;
    else if (code === 'M') phoneNum = d.phone;
    else if (code === 'G') phoneNum = d.paidNum;
    else phoneNum = d.whatsapp || d.phone;

    let finalNum = formatWAPhone(phoneNum, '91'); // CC എപ്പോഴും 91 ആയി എടുക്കും

    if (finalNum) {
        window.open(`https://wa.me/${finalNum}`, '_blank');
    } else {
        alert("Number not found!");
    }
}

// 🔥 SEND INVOICE / PENDING WA
window.sendWA = function (index, type = 'pending') {
    const d = allOrders[index];
    if (!d) return;
    const n = parseInt(d.quantity) || 1;
    const adminPhone = '7788990313';
    const safe = (val) => String(val || '').trim().toUpperCase();

    const dateObj = d.timestamp ? KafakDates.parse(d.timestamp) : new Date();
    const formattedTime = KafakDates.format(dateObj);

    let base = (typeof courierRates !== 'undefined' && courierRates.prices && courierRates.prices[n]) ? Number(courierRates.prices[n]) : (n * 650);

    let courier = 0;
    if (d.adminMeta && d.adminMeta.includes('DDelivery')) {
        let match = d.adminMeta.match(/DDelivery([a-zA-Z]+)_(\d+)/);
        if (match) courier = parseInt(match[2]) || 0;
    } else {
        let savedProvider = d.provider || d.Courier_Provider || null;
        let stateKey = getZoneKey(d.state, savedProvider);
        let courierBase = 0;
        let serviceMargin = 0;
        if (typeof courierRates !== 'undefined') {
            let p = savedProvider ? String(savedProvider).toUpperCase().trim() : '';
            let zoneData = (p ? (courierRates[`${stateKey} ${p}`] || courierRates[`${stateKey}_${p}`]) : null) || courierRates[`${stateKey} DEFAULT`] || courierRates[`${stateKey}_DEFAULT`] || courierRates[stateKey] || courierRates['REST OF INDIA DEFAULT'] || courierRates['REST OF INDIA'];
            if (zoneData && typeof zoneData === 'object' && zoneData.baseRate !== undefined) {
                courierBase = window.parseDynamicRate(zoneData.baseRate, n);
                serviceMargin = window.parseDynamicRate(zoneData.serviceCharge, n);
            } else if (zoneData && zoneData[n] !== undefined) {
                courierBase = Number(zoneData[n]);
            }
        }
        courier = courierBase + serviceMargin;
    }

    const storedBase=d.Product_Amount??d.quote?.productAmount;
    const storedCourier=d.Courier_Charge??d.quote?.courierAmount;
    if(storedBase!=null&&Number.isFinite(Number(storedBase)))base=Number(storedBase);
    if(storedCourier!=null&&Number.isFinite(Number(storedCourier)))courier=Number(storedCourier);
    const total = base + courier;

    const editLink = KafakBusinessOrder.privateLink('https://kafaklife.com/order.html',d);
    const isEng = (d.language === 'en');
    const editText = isEng ? "To check status or edit order: 👇" : "നിങ്ങളുടെ ഓർഡറിന്റെ സ്റ്റാറ്റസ് അറിയാനും മാറ്റങ്ങൾ വരുത്തുവാനും: 👇";

    const header = `*✅ Honey order confirmed!* 🍯\n⌚ _${formattedTime}_\n\n${editText}\n🔗 _${editLink}_\n`;


    const details = `\n____________________________________\n${KafakAddress.whatsappAddress(d)}\n\n${d.items?.length?d.items.map(i=>`*${safe(i.product)} ${Number(i.packGrams)}g × ${Number(i.quantity)}: ₹${Number(i.productAmount).toFixed(2)}*`).join('\n'):`*Qty: ${d.quantity}*`}\n*Amount: ₹${base} + ${courier}*\n*Total: ₹${total}/-*\n____________________________________`;

    let paymentNote = isEng ? "\n\n👉 Please send the screenshot after GPay.. 📸\n_(Packing starts only after receiving the screenshot)_" : "\n\nGpay ചെയ്തശേഷം സ്ക്രീൻഷോട്ട് അയക്കൂ.. 📸\n_(സ്ക്രീൻഷോട്ട് ലഭിച്ച ശേഷമാണ് പാക്കിംഗ് നടപടികൾ ആരംഭിക്കുക)_";

    const confirmationOnly = !['pending','sent'].includes(String(d.Status||d.status||'Pending').toLowerCase());
    const footer = confirmationOnly ? '' : `\n\n*GPay to: ${adminPhone} (KAFAK LLP)*${paymentNote}`;

    let phoneNum = "";
    const dropdown = document.getElementById(`wa-select-${type}-${index}`);
    let code = dropdown ? dropdown.value : '';

    if (code === 'W') phoneNum = d.whatsapp;
    else if (code === 'A') phoneNum = d.altphone;
    else if (code === 'M') phoneNum = d.phone;
    else if (code === 'G') phoneNum = d.paidNum;
    else phoneNum = KafakBusinessOrder.contact(d).number || d.whatsapp || d.phone;

    let finalNum = formatWAPhone(phoneNum, '91');

    if (finalNum) {
        window.open(`https://wa.me/${finalNum}?text=${encodeURIComponent(header + details + footer)}`, '_blank');
    } else {
        alert("Number not found!");
    }
}

// 🔥 SEND PAYMENT RECEIPT WA 
window.sendPaymentWA = function (oid, index, type = 'paid') {
    let order = allOrders.find(o => o.orderid === oid);
    if (!order) { alert("Order Data Missing!"); return; }

    let dropdown = document.getElementById(`wa-select-${type}-${index}`);
    let code = dropdown ? dropdown.value : 'W';

    let targetNum = "";
    if (code === 'M') targetNum = order.phone;
    else if (code === 'W') targetNum = order.whatsapp;
    else if (code === 'A') targetNum = order.altphone;
    else if (code === 'G') targetNum = order.paidNum;
    else targetNum = order.whatsapp || order.phone;

    let finalNum = formatWAPhone(targetNum, '91');
    if (!finalNum) { alert("No valid number found!"); return; }

    let trackLink = KafakBusinessOrder.privateLink('https://kafaklife.com/order.html',order);
    let msg = `✅ *Payment Received!* Thank you❤️\n*പേയ്‌മെന്റ് ലഭിച്ചു! നന്ദി*\n\n🚛 *Order will be delivered within 4-7 working days.*\n*4-7 ദിവസങ്ങൾക്കുള്ളിൽ ഓർഡർ നിങ്ങൾക്ക് ലഭിക്കുന്നതാണ് (അവധി ദിവസങ്ങൾ ഒഴികെ).*\n\n👇 *Order Status:*\n${trackLink}`;

    window.open(`https://wa.me/${finalNum}?text=${encodeURIComponent(msg)}`, '_blank');
}


// === 1. COURIER FILTER (SAFE VERSION + DIRECT FIX) ===
window.toggleCourierFilter = function (event, element, providerName, groupId) {
    if (window.cheruthenFilter) window.clearCheruthenFilter();
    if (event) event.stopPropagation(); // ക്ലിക്ക് പ്രശ്നങ്ങൾ ഒഴിവാക്കാൻ

    let isActive = element.classList.contains('active-filter');

    // ഫിൽറ്റർ കളർ റീസെറ്റ് ചെയ്യാൻ
    let header = element.closest('.sticky-date-wrapper');
    if (header) {
        header.querySelectorAll('.courier-filter').forEach(el => {
            el.classList.remove('active-filter');
            el.style.backgroundColor = 'transparent'; el.style.color = '#64748b';
        });
    }

    let container = element.closest('.tab-pane') || document.body;
    let allCards = container.querySelectorAll('.order-card');

    if (isActive) {
        // ഓഫ് ചെയ്യുമ്പോൾ എല്ലാം കാണിക്കുക
        allCards.forEach(card => {
            let col = card.closest('.col-12');
            if (col) col.style.display = '';
        });
        return;
    }

    // ഓൺ ചെയ്യുമ്പോൾ ഹൈലൈറ്റ് ചെയ്യുക
    element.classList.add('active-filter');
    element.style.backgroundColor = '#cbd5e1'; element.style.color = '#0f172a';

    let insideGroup = false;
    let elements = container.querySelectorAll('.sticky-date-wrapper, .col-12');

    elements.forEach(el => {
        if (el.classList.contains('sticky-date-wrapper')) {
            insideGroup = el.innerHTML.includes(groupId);
        } else if (el.classList.contains('col-12') && el.querySelector('.order-card')) {
            if (insideGroup) {
                // ഡാറ്റാ ആട്രിബ്യൂട്ടോ അല്ലെങ്കിൽ ഉള്ളിലെ ടെക്സ്റ്റോ വെച്ച് ഫിൽറ്റർ ചെയ്യുന്നു
                let searchName = providerName.toUpperCase().trim();
                let dataCourier = (el.getAttribute('data-card-courier') || '').toUpperCase();
                let textContent = el.innerHTML.toUpperCase();

                // 🔥 കാർഡിലെ Select Box-ൽ നിലവിൽ സെലക്ട് ചെയ്തിരിക്കുന്നത് എന്താണെന്ന് നോക്കുന്നു
                let isDirectSelected = false;
                el.querySelectorAll('select').forEach(sel => {
                    if (sel.value && sel.value.toUpperCase().includes('DIRECT')) {
                        isDirectSelected = true;
                    }
                });

                let match = false;

                if (searchName === 'DIRECT') {
                    // Direct ആണെങ്കിൽ സെലക്ട് ബോക്സിലെ വാല്യൂ 'DIRECT' ആണോ എന്ന് നോക്കുന്നു
                    if (isDirectSelected) {
                        match = true;
                    }
                    // സെലക്ട് ബോക്സ് വർക്ക് ആയില്ലെങ്കിൽ ബാക്കപ്പ് ആയി ഡാറ്റാ ആട്രിബ്യൂട്ട് നോക്കുന്നു
                    else if (dataCourier.includes('DIRECT') || dataCourier.includes('DDELIVERY')) {
                        match = true;
                    }
                } else {
                    // മറ്റ് കൊറിയറുകൾക്ക് (India Post മുതലായവ) താങ്കളുടെ പഴയ വർക്കിംഗ് കോഡ് തന്നെ!
                    if (dataCourier && dataCourier.includes(searchName)) match = true;
                    else if (!dataCourier && textContent.includes(searchName)) match = true;
                }

                if (match) el.style.display = '';
                else el.style.display = 'none';
            } else {
                el.style.display = ''; // മറ്റു ഡേറ്റുകളിലെ കാർഡുകൾ ഹൈഡ് ആവാതിരിക്കാൻ
            }
        }
    });
};

// === 2. BOTTLE QUANTITY FILTER (SAFE VERSION) ===
window.toggleQtyFilter = function (event, element, targetQty, groupId) {
    if (window.cheruthenFilter) window.clearCheruthenFilter();
    if (event) event.stopPropagation();

    let isActive = element.classList.contains('active-filter');

    let header = element.closest('.sticky-date-wrapper');
    if (header) {
        header.querySelectorAll('.qty-filter').forEach(el => {
            el.classList.remove('active-filter');
            el.style.backgroundColor = 'transparent'; el.style.color = '#64748b';
        });
    }

    let container = element.closest('.tab-pane') || document.body;
    let allCards = container.querySelectorAll('.order-card');

    if (isActive) {
        allCards.forEach(card => {
            let col = card.closest('.col-12');
            if (col) col.style.display = '';
        });
        return;
    }

    element.classList.add('active-filter');
    element.style.backgroundColor = '#e2e8f0'; element.style.color = '#0f172a';

    let insideGroup = false;
    let elements = container.querySelectorAll('.sticky-date-wrapper, .col-12');

    elements.forEach(el => {
        if (el.classList.contains('sticky-date-wrapper')) {
            insideGroup = el.innerHTML.includes(groupId);
        } else if (el.classList.contains('col-12') && el.querySelector('.order-card')) {
            if (insideGroup) {
                let cardQty = el.getAttribute('data-card-qty');

                // ആട്രിബ്യൂട്ട് കിട്ടിയില്ലെങ്കിൽ ഇൻപുട്ട് ബോക്സിൽ നിന്ന് എടുക്കാൻ ശ്രമിക്കുന്നു
                if (!cardQty) {
                    let qtyInput = el.querySelector('input[type="number"], select');
                    if (qtyInput) cardQty = qtyInput.value;
                }

                if (cardQty == targetQty) {
                    el.style.display = '';
                } else {
                    el.style.display = 'none';
                }
            } else {
                el.style.display = '';
            }
        }
    });
};

// === TAB LEVEL QTY FILTER ===
window.toggleTabQtyFilter = function (event, element, targetQty) {
    if (window.cheruthenFilter) window.clearCheruthenFilter();
    if (event) { event.preventDefault(); event.stopPropagation(); }

    let isActive = element.classList.contains('active-filter');
    let header = element.closest('.sticky-top');

    // ഈ ഹെഡ്ഡറിലെ ബാക്കി ഫിൽറ്ററുകൾ റീസെറ്റ് ചെയ്യുന്നു
    if (header) {
        header.querySelectorAll('.qty-filter, .ord-filter').forEach(el => {
            el.classList.remove('active-filter');
            el.style.backgroundColor = 'transparent'; el.style.color = '#64748b';
        });
    }

    let container = element.closest('.tab-pane');
    if (!container) return;

    let allCols = container.querySelectorAll('.col-12');

    // ഓഫ് ചെയ്യുകയാണെങ്കിൽ എല്ലാം കാണിക്കും
    if (isActive) {
        allCols.forEach(col => col.style.display = '');
        return;
    }

    // ഓൺ ആണെങ്കിൽ ഹൈലൈറ്റ് ചെയ്യുന്നു
    element.classList.add('active-filter');
    element.style.backgroundColor = '#e2e8f0'; element.style.color = '#0f172a';

    allCols.forEach(col => {
        if (!col.querySelector('.order-card')) return; // ഹെഡ്ഡറുകൾ സ്കിപ്പ് ചെയ്യാൻ

        let cardQty = col.getAttribute('data-card-qty');
        if (!cardQty) {
            let qtyInput = col.querySelector('input[type="number"], select');
            if (qtyInput) cardQty = qtyInput.value;
        }

        if (parseInt(cardQty) === parseInt(targetQty)) {
            col.style.display = '';
        } else {
            col.style.display = 'none';
        }
    });
};

// === TAB LEVEL ORDER COUNT FILTER ===
window.toggleTabOrdFilter = function (event, element, targetOrd) {
    if (window.cheruthenFilter) window.clearCheruthenFilter();
    if (event) { event.preventDefault(); event.stopPropagation(); }

    let isActive = element.classList.contains('active-filter');
    let header = element.closest('.sticky-top');

    if (header) {
        header.querySelectorAll('.qty-filter, .ord-filter').forEach(el => {
            el.classList.remove('active-filter');
            el.style.backgroundColor = 'transparent'; el.style.color = '#64748b';
        });
    }

    let container = element.closest('.tab-pane');
    if (!container) return;

    let allCols = container.querySelectorAll('.col-12');

    if (isActive) {
        allCols.forEach(col => col.style.display = '');
        return;
    }

    element.classList.add('active-filter');
    element.style.backgroundColor = '#e2e8f0'; element.style.color = '#0f172a';

    allCols.forEach(col => {
        let card = col.querySelector('.order-card');
        if (!card) return;

        let ordBadge = card.querySelector('.stats-badge-purple');
        let cardOrd = 1;

        if (ordBadge) {
            // കാർഡിലെ "1 Ords", "2 Ords" ടെക്സ്റ്റിൽ നിന്നും നമ്പർ എടുക്കുന്നു
            let match = ordBadge.innerText.match(/(\d+)\s*Ord/i);
            if (match) cardOrd = parseInt(match[1]);
        }

        if (parseInt(cardOrd) === parseInt(targetOrd)) {
            col.style.display = '';
        } else {
            col.style.display = 'none';
        }
    });
};

// === TAB LEVEL COURIER FILTER ===
window.toggleTabCourierFilter = function (event, element, providerName) {
    if (window.cheruthenFilter) window.clearCheruthenFilter();
    if (event) { event.preventDefault(); event.stopPropagation(); }

    let isActive = element.classList.contains('active-filter');
    let header = element.closest('.sticky-top');

    if (header) {
        header.querySelectorAll('.courier-filter, .qty-filter, .ord-filter').forEach(el => {
            el.classList.remove('active-filter');
            el.style.backgroundColor = 'transparent'; el.style.color = '#64748b';
        });
    }

    let container = element.closest('.tab-pane');
    if (!container) return;

    let allCols = container.querySelectorAll('.col-12');

    if (isActive) {
        allCols.forEach(col => col.style.display = '');
        return;
    }

    element.classList.add('active-filter');
    element.style.backgroundColor = '#cbd5e1'; element.style.color = '#0f172a';

    let searchName = providerName.toUpperCase().trim();

    allCols.forEach(col => {
        let card = col.querySelector('.order-card');
        if (!card) return;

        let isMatch = false;
        let selectBox = card.querySelector('select');
        let selectVal = selectBox ? selectBox.value.toUpperCase().trim() : '';
        let dataCourier = (col.getAttribute('data-card-courier') || '').toUpperCase().trim();

        if (searchName === 'DIRECT') {
            if (selectVal.includes('DIRECT') || dataCourier.includes('DIRECT') || dataCourier.includes('DDELIVERY')) {
                isMatch = true;
            }
        } else {
            if (selectVal.includes(searchName) || dataCourier.includes(searchName)) {
                isMatch = true;
            }
        }

        col.style.display = isMatch ? '' : 'none';
    });
};


// 🔥 ബുക്ക് ചെയ്ത ഡാറ്റ സെർവറിലേക്ക് സിങ്ക് ചെയ്യാൻ സഹായിക്കുന്ന ഫംഗ്ഷൻ
window.markAsIndiaPostBooked = function (oid, tariff) {
    let order = allOrders.find(o => o.orderid === oid);
    if (!order) return;

    let currentMeta = String(order.adminMeta || '');
    if (currentMeta.includes('IB_')) return;

    // പഴയ IB ഉണ്ടെങ്കിൽ അത് മാറ്റി തുകയോട് കൂടിയ പുതിയ IB_52 വെക്കുന്നു
    let cleanMeta = currentMeta.replace(/\bIB\b/g, '').trim();
    let newMeta = cleanMeta ? cleanMeta + " IB_" + tariff : "IB_" + tariff;

    order.adminMeta = newMeta;

    // 🔥 ഇത് സിങ്ക് ലിസ്റ്റിലേക്ക് ചേർക്കുന്നു (എല്ലാ ഫോണിലും കാണാൻ)
    let updates = JSON.parse(localStorage.getItem('pendingUpdates') || "[]");
    let metaIdx = updates.findIndex(u => u.oid === oid && u.action === 'meta' && u.provider === undefined);

    if (metaIdx > -1) {
        updates[metaIdx].meta = newMeta;
    } else {
        updates.push({ oid: oid, action: 'meta', meta: newMeta, oldMeta: currentMeta, status: order.Status, time: new Date().getTime() });
    }

    localStorage.setItem('pendingUpdates', JSON.stringify(updates));
    localStorage.setItem('allOrdersCache', JSON.stringify(allOrders));

    if (typeof updateSyncButtonUI === 'function') updateSyncButtonUI();
};

// 🔥 ഇന്ത്യ പോസ്റ്റിലേക്ക് ഒന്നിച്ചു ബുക്ക് ചെയ്യാനുള്ള യഥാർത്ഥ ഫംഗ്ഷൻ
window.bookSelectedAtIndiaPost = async function () {
    let selectedCheckboxes = document.querySelectorAll('#list-disp-tracked .order-cb:checked');
    let ordersToBook = [];

    selectedCheckboxes.forEach(cb => {
        let order = allOrders[cb.value];
        if (order) {
            let provider = String(order.provider || order.Courier_Provider || '').toUpperCase();
            if (provider.includes('INDIA POST') || provider.includes('POST') || provider.includes('SPEED')) {
                if (order.tracking) {
                    ordersToBook.push(order);
                }
            }
        }
    });

    if (ordersToBook.length === 0) {
        Swal.fire('No Valid Orders', 'Select at least one India Post order to book!', 'warning');
        return;
    }

    const result = await Swal.fire({
        title: 'Book at India Post?',
        text: `You have selected ${ordersToBook.length} order(s) for Manifesting.`,
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: 'Yes, Book Now',
        confirmButtonColor: '#d33'
    });

    if (!result.isConfirmed) return;

    Swal.fire({
        title: 'Booking Orders...',
        html: 'Sending data to India Post API...<br><b>Please wait...</b>',
        allowOutsideClick: false,
        didOpen: () => { Swal.showLoading(); }
    });

    let payload = {
        action: 'bulkIndiaPostBooking',
        orders: ordersToBook.map(o => ({
            orderid: o.orderid,
            tracking: o.tracking,
            name: o.name,
            phone: o.phone,
            house: o.house,
            place: o.place,
            district: o.district,
            state: o.state,
            pincode: o.pincode,
            quantity: o.quantity
        }))
    };

    adminServiceFetch(scriptURL, {
        method: 'POST',
        body: JSON.stringify(payload)
    }).then(res => res.json()).then(data => {

        if (data.success || data.result === 'success') {
            let validBarcodes = {};
            let errorBarcodes = {};

            if (data.valid_articles) {
                data.valid_articles.forEach(art => {
                    validBarcodes[art.barcode_no] = art.calculated_tariff || 0;
                });
            }
            if (data.error_articles) {
                data.error_articles.forEach(art => {
                    errorBarcodes[art.barcode_no] = art.errors ? art.errors.join(', ') : 'Rejected by India Post';
                });
            }

            // 🔥 ബുക്ക് ചെയ്തതും എറർ വന്നതുമായവ ലിസ്റ്റ് ആയി കാണിക്കുന്ന ഭാഗം
            let resultHtml = '<div style="text-align:left; max-height:300px; overflow-y:auto; font-size:13px; margin-top:10px;">';
            let successCount = 0;

            ordersToBook.forEach(o => {
                if (validBarcodes[o.tracking] !== undefined) {
                    let tariff = validBarcodes[o.tracking];
                    markAsIndiaPostBooked(o.orderid, tariff);

                    // സക്സസ്സ് ആയാൽ ലിസ്റ്റിൽ കാണിക്കുന്നത്
                    resultHtml += `<div style="padding:10px; border-bottom:1px solid #eee; background:#f0fdf4; border-radius:6px; margin-bottom:5px;">
                                    <div class="d-flex justify-content-between align-items-center">
                                        <strong class="text-success"><i class="fas fa-check-circle me-2"></i>${o.name}</strong>
                                        <span class="badge bg-success bg-opacity-10 text-success border border-success border-opacity-25">₹${tariff}</span>
                                    </div>
                                   </div>`;
                    successCount++;
                } else if (errorBarcodes[o.tracking]) {
                    // എറർ വന്നാൽ ലിസ്റ്റിൽ കാണിക്കുന്നത്
                    resultHtml += `<div style="padding:10px; border-bottom:1px solid #eee; background:#fff5f5; border-radius:6px; margin-bottom:5px;">
                                    <div class="d-flex justify-content-between align-items-center mb-1">
                                        <strong class="text-danger"><i class="fas fa-times-circle me-2"></i>${o.name}</strong>
                                        <span class="badge bg-danger bg-opacity-10 text-danger border border-danger border-opacity-25">${o.tracking}</span>
                                    </div>
                                    <div class="text-danger small ms-4" style="font-size:11px;">Error: ${errorBarcodes[o.tracking]}</div>
                                   </div>`;
                }
            });
            resultHtml += '</div>';

            let titleMsg = successCount > 0 ? `Booked ${successCount} out of ${ordersToBook.length}!` : 'Booking Failed!';
            let iconType = successCount === ordersToBook.length ? 'success' : (successCount > 0 ? 'warning' : 'error');

            Swal.fire({
                title: titleMsg,
                html: resultHtml,
                icon: iconType,
                confirmButtonText: 'OK',
                customClass: { popup: 'ios-popup' }
            }).then(() => {
                filterOrders(false);
            });

        } else {
            let errMsg = "Validation Error or API Error";
            if (data.errors && data.errors[0]) errMsg = data.errors[0].msg;
            else if (data.message) errMsg = data.message;
            Swal.fire('Error', errMsg, 'error');
        }
    }).catch(err => {
        Swal.fire('Error', 'Network Error.', 'error');
    });
};


// 🔥 അഡ്മിൻ മെറ്റ അപ്ഡേറ്റ് ചെയ്യുന്ന ഭാഗത്ത് പുതിയ സ്റ്റാറ്റസ് സേവ് ചെയ്യാൻ (ഇതും ഏറ്റവും താഴെ കൊടുക്കുക)

const updateAdminMetaBeforeIndiaPost = window.updateAdminMeta;
window.updateAdminMeta = function (oid, type, value) {
    if (type === 'indiapost_booked') {
        let order = allOrders.find(o => o.orderid === oid);
        if (order) {
            let currentMeta = String(order.adminMeta || '');
            if (!currentMeta.includes('IB')) {
                order.adminMeta = currentMeta ? currentMeta + " IB" : "IB";
                localStorage.setItem('allOrdersCache', JSON.stringify(allOrders));
            }
        }
        return;
    }
    updateAdminMetaBeforeIndiaPost(oid, type, value);
};


// ==========================================
// 📦 POSTAL TRACKER SCANNER (WITH LOCAL SYNC)
// ==========================================
let scannedTrackers = JSON.parse(localStorage.getItem('pendingPostalTrackers') || "[]");
let postalQrScanner = null;
let isScanPaused = false;
let isPostalScannerRunning = false; // 🔥 പുതുതായി ചേർത്തത് (ക്യാമറ ഓൺ ആയോ എന്ന് നോക്കാൻ)

window.openPostalScanner = function () {
    isScanPaused = false;
    isPostalScannerRunning = false; // വിൻഡോ തുറക്കുമ്പോൾ Reset ചെയ്യുന്നു

    let html = `
        <div class="text-center">
            <div id="postal-reader" style="width: 100%; max-width: 400px; margin: 0 auto; border-radius:10px; overflow:hidden;"></div>

            <div class="mt-3 p-2 border rounded shadow-sm" style="background:#fff3cd; border-color:#ffeeba;">
                <label class="fw-bold small text-dark mb-1"><i class="fas fa-edit text-warning"></i> Verify / Edit Scanned Code:</label>
                <div class="input-group shadow-sm">
                    <input type="text" id="verify-track-input" class="form-control fw-bold text-uppercase text-center fs-5" placeholder="Scanning..." maxlength="13">
                    <button class="btn btn-warning px-3" onclick="clearVerifyInput()" title="Clear & Scan Again"><i class="fas fa-times"></i></button>
                    <button class="btn btn-success fw-bold px-3" onclick="confirmScannedTracker()" id="btn-confirm-track" disabled><i class="fas fa-check"></i> ADD</button>
                </div>
                <div class="text-muted mt-1" style="font-size:10px;">Check the code and click ADD</div>
            </div>

            <div class="mt-3">
                <div class="d-flex justify-content-around mb-2 fw-bold" style="font-size:12px;">
                    <span class="text-primary">Normal <span class="badge bg-primary ms-1" id="count-cl">0</span></span>
                    <span class="text-danger">Speed <span class="badge bg-danger ms-1" id="count-el">0</span></span>
                </div>
                <ul id="scanned-list" class="list-group text-start shadow-sm" style="max-height: 120px; overflow-y: auto; font-size:12px;"></ul>
            </div>
        </div>
    `;

    Swal.fire({
        title: '<i class="fas fa-barcode"></i> Postal Scanner',
        html: html,
        showCancelButton: false,
        confirmButtonText: 'Close Window',
        confirmButtonColor: '#333',
        allowOutsideClick: false,
        didOpen: () => {
            updatePostalTrackerUI();

            document.getElementById('verify-track-input').addEventListener('input', function () {
                let val = this.value.toUpperCase().trim();
                document.getElementById('btn-confirm-track').disabled = (val.length !== 13);
            });

            postalQrScanner = new Html5Qrcode("postal-reader");
            postalQrScanner.start({ facingMode: "environment" }, { fps: 15, qrbox: { width: 250, height: 100 } }, onPostalScanSuccess)
                .then(() => {
                    isPostalScannerRunning = true; // 🔥 ക്യാമറ പൂർണ്ണമായും ഓൺ ആയെന്ന് ഉറപ്പാക്കുന്നു
                })
                .catch(err => console.log("Camera Error: ", err));
        }
    }).then((result) => {
        if (postalQrScanner) {
            // 🔥 ക്യാമറ ഓൺ ആയെങ്കിൽ മാത്രം Stop ചെയ്യുന്നു, അല്ലാത്തപക്ഷം വെറുതെ Clear ചെയ്യുന്നു
            if (isPostalScannerRunning) {
                postalQrScanner.stop().then(() => {
                    postalQrScanner.clear();
                }).catch(e => console.log(e));
            } else {
                try { postalQrScanner.clear(); } catch (e) { }
            }
        }
        updateSyncButtonUI(); // എറർ ഇല്ലാതെ സിങ്ക് ബട്ടൺ അപ്ഡേറ്റ് ആകും
    });
}

function onPostalScanSuccess(decodedText) {
    if (isScanPaused) return;

    let text = decodedText.trim().toUpperCase();

    if (text.length === 13 && text.endsWith("IN")) {
        isScanPaused = true;
        if (typeof playBeep === 'function') playBeep();

        let inputEl = document.getElementById('verify-track-input');
        inputEl.value = text;

        document.getElementById('btn-confirm-track').disabled = false;

        inputEl.style.backgroundColor = '#d1e7dd';
        setTimeout(() => { inputEl.style.backgroundColor = ''; }, 500);
    }
}

window.clearVerifyInput = function () {
    let inputEl = document.getElementById('verify-track-input');
    inputEl.value = "";
    document.getElementById('btn-confirm-track').disabled = true;
    isScanPaused = false;
}


window.confirmScannedTracker = function () {
    let inputEl = document.getElementById('verify-track-input');
    let text = inputEl.value.toUpperCase().trim();

    if (text.length !== 13 || !text.endsWith("IN") || !(text.startsWith("C") || text.startsWith("E"))) {
        Swal.showValidationMessage("Invalid Format! Example: CL123456789IN");
        return;
    }

    if (scannedTrackers.some(t => t.id === text)) {
        alert("This ID is already added in the list!");
        clearVerifyInput();
        return;
    }

    let type = text.startsWith("E") ? "Speed" : "Normal";
    scannedTrackers.push({ id: text, type: type });

    // 🔥 ലോക്കൽ മെമ്മറിയിലേക്ക് സേവ് ചെയ്യുന്നു
    localStorage.setItem('pendingPostalTrackers', JSON.stringify(scannedTrackers));

    updatePostalTrackerUI();
    updateSyncButtonUI(); // സിങ്ക് ബട്ടൺ അലർട്ട് തൽക്ഷണം കാണിക്കാൻ
    clearVerifyInput();
}

window.updatePostalTrackerUI = function () {
    let clCount = document.getElementById('count-cl');
    if (clCount) clCount.innerText = scannedTrackers.filter(t => t.type === 'Normal').length;

    let elCount = document.getElementById('count-el');
    if (elCount) elCount.innerText = scannedTrackers.filter(t => t.type === 'Speed').length;

    let list = document.getElementById('scanned-list');
    if (!list) return; // സിങ്ക് വിൻഡോയിൽ നിന്ന് ഡിലീറ്റ് ചെയ്യുമ്പോൾ എറർ വരാതിരിക്കാൻ

    list.innerHTML = '';

    for (let i = scannedTrackers.length - 1; i >= 0; i--) {
        let t = scannedTrackers[i];
        let color = t.type === 'Speed' ? 'text-danger' : 'text-primary';
        let bg = t.type === 'Speed' ? 'bg-danger' : 'bg-primary';

        let li = `
            <li class="list-group-item d-flex justify-content-between align-items-center py-1 fw-bold ${color}">
                <div class="d-flex align-items-center gap-2">
                    <button class="btn btn-sm btn-danger py-0 px-1 shadow-sm d-flex align-items-center justify-content-center" style="font-size:11px; border-radius:4px; height: 20px; width: 22px;" onclick="removeScannedTracker('${t.id}')" title="Remove">
                        <i class="fas fa-times text-white"></i>
                    </button>
                    <span>${t.id}</span>
                </div>
                <span class="badge ${bg}">${t.type}</span>
            </li>
        `;
        list.insertAdjacentHTML('beforeend', li);
    }
}

window.removeScannedTracker = function (id) {
    scannedTrackers = scannedTrackers.filter(t => t.id !== id);
    localStorage.setItem('pendingPostalTrackers', JSON.stringify(scannedTrackers));
    updatePostalTrackerUI();
    updateSyncButtonUI();

    // സിങ്ക് വിൻഡോ ഓപ്പൺ ആണെങ്കിൽ അവിടെയും ലിസ്റ്റ് അപ്ഡേറ്റ് ആവാൻ
    if (document.getElementById('sync-preview-list')) {
        renderSyncList();
    }
}

function uploadPostalTrackers(trackers) {
    Swal.fire({ title: 'Saving to Sheet...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    adminServiceFetch(scriptURL, {
        method: 'POST',
        body: JSON.stringify({ action: 'addPostalTrackers', trackers: trackers })
    }).then(res => res.json()).then(data => {
        if (data.result === 'success') {
            Swal.fire('Success', `${data.added} Trackers saved to sheet!`, 'success');
            if (typeof refreshTrackingBalance === 'function') refreshTrackingBalance();
        } else {
            Swal.fire('Error', 'Failed to save', 'error');
        }
    }).catch(err => Swal.fire('Error', 'Network Error', 'error'));
}


// 🔥 Cache-ൽ നിന്ന് പഴയ ബാലൻസ് എടുക്കുന്നു
let savedBal = businessApi ? null : localStorage.getItem('trackingBalanceCache');
window.trackingBalance = savedBal ? JSON.parse(savedBal) : { normal: 0, speed: 0, fetched: false };
window.isFetchingBalance = false; // 🔥 സ്റ്റക്ക് ആവാതിരിക്കാൻ ഗ്ലോബൽ ആക്കി

window.updateBalanceUI = function () {
    let displays = document.querySelectorAll('.tracking-balance-display-class');
    if (displays.length === 0) return; // കാർഡുകൾ വന്നിട്ടില്ലെങ്കിൽ സ്കിപ്പ് ചെയ്യാം

    let pendingTrackers = JSON.parse(localStorage.getItem('pendingPostalTrackers') || "[]");
    let pendingNormal = pendingTrackers.filter(t => t.type === 'Normal').length;
    let pendingSpeed = pendingTrackers.filter(t => t.type === 'Speed').length;

    let n = window.trackingBalance.fetched ? (window.trackingBalance.normal + pendingNormal) : '?';
    let s = window.trackingBalance.fetched ? (window.trackingBalance.speed + pendingSpeed) : '?';

    displays.forEach(d => {
        d.innerHTML = `
            <span class="badge bg-primary shadow-sm" style="font-size:10px;">Normal: ${n}</span> 
            <span class="badge bg-danger shadow-sm" style="font-size:10px;">Speed: ${s}</span>
        `;
    });
};

window.refreshTrackingBalance = function (force = false) {
    if (window.trackingBalance.fetched && force !== true) {
        if (typeof updateBalanceUI === 'function') updateBalanceUI();
        return;
    }

    if (window.isFetchingBalance) return;
    window.isFetchingBalance = true;

    // Spinner kanikkan
    let displays = document.querySelectorAll('.tracking-balance-display-class');
    displays.forEach(d => {
        d.innerHTML = '<i class="fas fa-spinner fa-spin text-primary" style="font-size:11px;"></i>';
    });

    // 🔥 MAIN FIX: Offline aayi kidakkunna reverts undenkil adyam athu serverilekku ayakkunnu
    let offlineReverts = JSON.parse(localStorage.getItem('offlineRevertTrackers') || "[]");

    if (navigator.onLine && offlineReverts.length > 0) {
        adminServiceFetch(scriptURL, {
            method: 'POST',
            body: JSON.stringify({ action: 'revertTrackers', trackers: offlineReverts })
        }).then(res => res.json()).then(data => {
            if (data.result === 'success') {
                localStorage.removeItem('offlineRevertTrackers'); // Local ninnu maaykkunnu
                console.log("Offline tracking numbers reverted before refresh!");
            }
            fetchCurrentBalance(); // Athinu shesham mathram balance edukkunnu
        }).catch(e => {
            fetchCurrentBalance();
        });
    } else {
        // Offline reverts illenkil nere balance edukkunnu
        fetchCurrentBalance();
    }

    // 📦 Serveril ninnu puthiya balance edukkunna main function
    function fetchCurrentBalance() {
        adminServiceFetch(scriptURL, {
            method: 'POST',
            body: JSON.stringify({ action: 'getTrackingBalance' })
        }).then(res => res.json()).then(data => {
            if (data.result !== 'success' || !Number.isInteger(data.normal) || data.normal < 0 || !Number.isInteger(data.speed) || data.speed < 0) throw Error('Tracking balance was not confirmed');
            window.trackingBalance = { normal: data.normal, speed: data.speed, fetched: true };
            localStorage.setItem('trackingBalanceCache', JSON.stringify(window.trackingBalance));

            window.isFetchingBalance = false;
            if (typeof updateBalanceUI === 'function') updateBalanceUI();
        }).catch(e => {
            console.log("Tracking Fetch Error:", e);
            window.isFetchingBalance = false;

            let errDisplays = document.querySelectorAll('.tracking-balance-display-class');
            errDisplays.forEach(d => { d.innerHTML = `<span class="badge bg-warning text-dark" style="font-size:10px;">Error</span>`; });
        });
    }
};


// സ്ക്രീനിൽ ലോഡ് ആകുമ്പോഴും തനിയെ ബാലൻസ് കാണിക്കാൻ:
setInterval(() => {
    let displays = document.querySelectorAll('#tracking-balance-display');
    let needsUpdate = false;
    displays.forEach(d => {
        if (d.innerText.includes('Checking')) needsUpdate = true;
    });
    if (needsUpdate && !isFetchingBalance) refreshTrackingBalance(false);
}, 2000);

// 🔥 EDIT PHONE NUMBERS MODAL & LOGIC
window.openPhoneEditModal = function (oid) {
    let order = allOrders.find(o => o.orderid === oid);
    if (!order) { Swal.fire('Error', 'Order not found!', 'error'); return; }

    let html = `
        <div class="text-start">
            <label class="form-label small fw-bold text-muted mb-1">Main Phone</label>
            <input type="text" id="edit-ph-main" class="form-control mb-3" value="${order.phone || ''}">

            <label class="form-label small fw-bold text-muted mb-1">WhatsApp Number</label>
            <input type="text" id="edit-ph-wa" class="form-control mb-3" value="${order.whatsapp || ''}">

            <label class="form-label small fw-bold text-muted mb-1">Alternative Phone</label>
            <input type="text" id="edit-ph-alt" class="form-control mb-3" value="${order.altphone || ''}">

            <label class="form-label small fw-bold text-muted mb-1">Paid Number (GPay/PhonePe)</label>
            <input type="text" id="edit-ph-paid" class="form-control mb-3" value="${order.paidNum || ''}">
            
            <div class="alert alert-warning mt-2 mb-0" style="font-size:11px; padding:8px;">
                <i class="fas fa-info-circle"></i> <b>Country Code:</b> വിദേശ നമ്പറുകൾ (eg: 97150...) ആണെങ്കിൽ കോഡ് ഉൾപ്പെടെ തന്നെ അടിക്കുക. സാധാരണ 10 അക്ക നമ്പറിന് മുൻപിൽ '91' ചേർക്കേണ്ടതില്ല.
            </div>
        </div>
    `;

    Swal.fire({
        title: '<i class="fas fa-phone-alt text-primary"></i> Edit Phones',
        html: html,
        showCancelButton: true,
        confirmButtonText: '<i class="fas fa-save"></i> Save Changes',
        confirmButtonColor: '#198754',
        preConfirm: () => {
            return {
                phone: document.getElementById('edit-ph-main').value.trim(),
                whatsapp: document.getElementById('edit-ph-wa').value.trim(),
                altphone: document.getElementById('edit-ph-alt').value.trim(),
                paidNum: document.getElementById('edit-ph-paid').value.trim()
            }
        }
    }).then((result) => {
        if (result.isConfirmed) {
            savePhoneNumbers(oid, result.value);
        }
    });
}

window.savePhoneNumbers = function (oid, data) {
    let order = allOrders.find(o => o.orderid === oid);
    if (!order) { Swal.fire('Error', 'Order not found!', 'error'); return; }

    let updates = JSON.parse(localStorage.getItem('pendingUpdates') || "[]");
    let existingIndex = updates.findIndex(u => u.oid === oid && u.action === 'phones');

    // പഴയ നമ്പറുകൾ സേവ് ചെയ്തു വെക്കാം (അൺഡൂ ചെയ്യാൻ)
    let oldPhones = existingIndex > -1 ? updates[existingIndex].oldPhones : {
        phone: order.phone || "",
        whatsapp: order.whatsapp || "",
        altphone: order.altphone || "",
        paidNum: order.paidNum || ""
    };

    // Fold an earlier Paid Phone draft into the full phone edit, preserving
    // the server value for undo and removing the competing write.
    const paidDraft = updates.find(u => u.oid === oid && u.action === 'paidNum');
    if (paidDraft) {
        oldPhones = { ...oldPhones, paidNum: paidDraft.oldNum ?? oldPhones.paidNum };
        updates = updates.filter(u => !(u.oid === oid && u.action === 'paidNum'));
        existingIndex = updates.findIndex(u => u.oid === oid && u.action === 'phones');
    }

    // ഓർഡർ ലോക്കലായി മാത്രം അപ്ഡേറ്റ് ചെയ്യുന്നു
    order.phone = data.phone;
    order.whatsapp = data.whatsapp;
    order.altphone = data.altphone;
    order.paidNum = data.paidNum;

    let updateObj = {
        oid: oid,
        action: 'phones',
        data: data,
        oldPhones: oldPhones,
        time: new Date().getTime()
    };

    // പഴയ നമ്പറും പുതിയ നമ്പറും സെയിം ആണെങ്കിൽ സിങ്ക് ലിസ്റ്റിൽ നിന്ന് ഒഴിവാക്കാം
    let isSame = (data.phone === oldPhones.phone && data.whatsapp === oldPhones.whatsapp && data.altphone === oldPhones.altphone && data.paidNum === oldPhones.paidNum);

    if (isSame) {
        if (existingIndex > -1) updates.splice(existingIndex, 1);
    } else {
        if (existingIndex > -1) updates[existingIndex] = updateObj;
        else updates.push(updateObj);
    }

    localStorage.setItem('pendingUpdates', JSON.stringify(updates));
    localStorage.setItem('allOrdersCache', JSON.stringify(allOrders));

    if (typeof updateSyncButtonUI === 'function') updateSyncButtonUI();
    if (typeof renderTabs === 'function') filterOrders(false);

    Swal.fire({
        icon: 'success',
        title: 'Added to Sync Queue!',
        text: 'Check WA button. Then click Sync.',
        toast: true,
        position: 'top-end',
        showConfirmButton: false,
        timer: 3000
    });
}

// 🔥 SAFE REVERT LOGIC (Handles Offline Situations)
window.safeRevertTrackers = function (trackersArray) {
    if (!trackersArray || trackersArray.length === 0) return;

    let offlineReverts = JSON.parse(localStorage.getItem('offlineRevertTrackers') || "[]");

    if (!navigator.onLine) {
        // Net illenkil local aayi save cheyyunnu
        let combined = offlineReverts.concat(trackersArray);
        localStorage.setItem('offlineRevertTrackers', JSON.stringify(combined));
        console.log("Offline: Trackers saved to local revert queue.");
        return;
    }

    // Net undenkil server-lekku ayakkunnu
    adminServiceFetch(scriptURL, {
        method: 'POST',
        body: JSON.stringify({ action: 'revertTrackers', trackers: trackersArray })
    }).catch(e => {
        // Ayakkunna samayathu net poyal, local aayi save cheyyunnu
        let combined = offlineReverts.concat(trackersArray);
        localStorage.setItem('offlineRevertTrackers', JSON.stringify(combined));
    });
};

window.processOfflineReverts = function () {
    if (!navigator.onLine) return;

    let offlineReverts = JSON.parse(localStorage.getItem('offlineRevertTrackers') || "[]");
    if (offlineReverts.length > 0) {
        adminServiceFetch(scriptURL, {
            method: 'POST',
            body: JSON.stringify({ action: 'revertTrackers', trackers: offlineReverts })
        }).then(res => res.json()).then(data => {
            if (data.result === 'success') {
                localStorage.removeItem('offlineRevertTrackers'); // Server-il ethiyal local clear cheyyunnu
                console.log("Offline tracking numbers reverted successfully!");
            }
        }).catch(e => console.log("Waiting for net to revert trackers..."));
    }
};

// ==========================================================
// 🔥 ADMIN PANEL: INDIA POST LIVE TRACKING POPUP
// ==========================================================
window.showAdminTrackingPopup = function (trackId) {
    Swal.fire({
        title: 'Tracking Parcel...',
        html: `<div class="mt-2 text-primary fw-bold fs-5">${trackId}</div>
               <div class="small text-muted mt-2">Fetching live status from India Post...</div>`,
        allowOutsideClick: false,
        didOpen: () => { Swal.showLoading(); }
    });

    businessApi.request('/admin/parcel-tracking?'+new URLSearchParams({trackingId:trackId}))
        .then(res => {
            let ipData = res.trackingData || res;

            if (ipData && ipData.status_code === 200 && ipData.data && ipData.data.length > 0) {
                let articleData = ipData.data[0];
                let events = articleData.tracking_details || [];

                if (events.length === 0) {
                    Swal.fire({ icon: 'error', title: 'No Data Found', text: 'Tracking details are currently unavailable for this ID.', confirmButtonColor: '#333' });
                    return;
                }

                // 🔥 ഏറ്റവും പുതിയ ഡാറ്റ മുകളിൽ വരാൻ ഡേറ്റ് & ടൈം അനുസരിച്ച് സോർട്ട് ചെയ്യുന്നു
                let sortedEvents = [...events].sort((a, b) => {
                    let dateA = new Date(`${a.date || ''} ${a.time || ''}`);
                    let dateB = new Date(`${b.date || ''} ${b.time || ''}`);
                    return dateB - dateA;
                });

                let timelineHtml = `<div style="text-align:left; max-height: 350px; overflow-y: auto; padding: 10px 15px; border-left: 3px solid #3b82f6; margin-left: 15px; margin-top: 10px;">`;

                sortedEvents.forEach((ev, index) => {
                    let isLatest = index === 0;
                    let dotColor = isLatest ? '#10b981' : '#cbd5e1';
                    let textColor = isLatest ? '#0f172a' : '#475569';
                    let dateStr = ev.date ? ev.date.split('T')[0] : '';

                    timelineHtml += `
                    <div style="position: relative; margin-bottom: 18px; padding-left: 20px;">
                        <span style="position: absolute; left: -26.5px; top: 2px; background: ${dotColor}; width: 14px; height: 14px; border-radius: 50%; border: 3px solid #fff; box-shadow: 0 0 0 1px ${dotColor};"></span>
                        <div style="font-size:10px; color:#64748b; font-weight:800; letter-spacing:0.5px;">${dateStr} • ${ev.time || ''}</div>
                        <div style="font-size:13px; font-weight:800; color:${textColor}; margin-top:2px;">${ev.event || 'Status Updated'}</div>
                        <div style="font-size:11px; color:#64748b; font-weight:600; margin-top:2px;"><i class="fas fa-map-marker-alt text-danger me-1"></i> ${ev.office || 'Post Office'}</div>
                    </div>`;
                });
                timelineHtml += `</div>`;

                Swal.fire({
                    title: `<div style="font-size:16px; font-weight:800;"><i class="fas fa-shipping-fast text-primary me-2"></i>Live Tracking Status</div>`,
                    html: timelineHtml,
                    showCloseButton: true,
                    confirmButtonText: 'Close',
                    confirmButtonColor: '#333',
                    customClass: { popup: 'rounded-4 ios-popup' }
                });
            } else {
                Swal.fire({ icon: 'error', title: 'No Data Found', text: 'Tracking details are currently unavailable for this ID.', confirmButtonColor: '#333' });
            }
        })
        .catch(err => {
            console.error(err);
            Swal.fire('Error', 'Network connection failed. Try again.', 'error');
        });
};

// 3. പോപ്പപ്പിൽ ടൈംലൈൻ വരയ്ക്കാനുള്ള ഫംഗ്ഷൻ
window.renderAdminTimeline = function (trackId, eventsJson) {
    let events = JSON.parse(decodeURIComponent(eventsJson));

    let timelineCss = `<style>
        .kafak-timeline-wrapper { text-align: left; max-height: 400px; overflow-y: auto; padding: 20px 15px 20px 25px; }
        .kafak-timeline-item { position: relative; margin-bottom: 20px; padding-left: 35px; z-index: 2; }
        .kafak-timeline-item:not(:last-child)::after { content: ''; position: absolute; left: 9px; top: 22px; height: calc(100% + 20px); width: 2px; background: #cbd5e1; z-index: 1; }
        .kafak-timeline-dot { position: absolute; left: 3px; top: 12px; width: 14px; height: 14px; border-radius: 50%; border: 3px solid #fff; box-shadow: 0 0 0 2px #cbd5e1; z-index: 3; background: #fff; }
        .kafak-timeline-item.latest .kafak-timeline-dot { background: #16a34a; box-shadow: 0 0 0 2px #16a34a; }
        .kafak-timeline-item.old .kafak-timeline-dot { background: #94a3b8; }
        .kafak-timeline-content { padding: 10px 15px; border-radius: 12px; background: #f8fafc; }
        .kafak-timeline-item.latest .kafak-timeline-content { background: #f0fdf4; border: 1px solid #b91c1c20; }
    </style>`;

    let timelineHtml = timelineCss + `<div class="kafak-timeline-wrapper">`;

    events.forEach((ev, idx) => {
        let isLatest = idx === 0;
        let itemClass = isLatest ? 'kafak-timeline-item latest' : 'kafak-timeline-item old';
        let statusColor = isLatest ? '#16a34a' : '#1e293b';

        let datePart = ev.date ? ev.date.split('T')[0] : '';
        let timePart = ev.time || '';

        timelineHtml += `
            <div class="${itemClass}">
                <span class="kafak-timeline-dot"></span>
                <div class="kafak-timeline-content shadow-sm">
                    <div style="font-size:10px; font-weight:700; color:#94a3b8;">${datePart} • ${timePart}</div>
                    <div style="font-size:13px; font-weight:800; color:${statusColor};">${ev.event || ev.status || 'Updated'}</div>
                    <div style="font-size:11px; color:#64748b;"><i class="fas fa-map-marker-alt me-1"></i>${ev.office || 'Post Office'}</div>
                </div>
            </div>`;
    });
    timelineHtml += `</div>`;

    Swal.fire({
        title: `<div style="font-size:16px; font-weight:800;">Tracking Journey: ${trackId}</div>`,
        html: timelineHtml,
        showCloseButton: true,
        confirmButtonText: 'Close',
        confirmButtonColor: '#333',
        customClass: { popup: 'rounded-4', htmlContainer: 'p-0' }
    });
}

window.openPostalEntry=()=>PostalEntry.open(async(trackers)=>{const response=await adminServiceFetch(scriptURL,{method:"POST",body:JSON.stringify({action:"addPostalTrackers",trackers})});const data=await response.json();if(data.result!=="success")throw Error(data.error||data.message||"Save failed");refreshTrackingBalance(true);return data;},trackers=>{if(!businessApi)throw Error("Connect to Kafak Business to check trackers before saving.");return businessApi.request("/admin/postal-check",{method:"POST",data:{trackers}});});

window.openBatchSalaryPanel=function(){const tab=document.getElementById('tab-batch-salary');bootstrap.Tab.getOrCreateInstance(tab).show();window.mountSalaryShares?.(businessApi,document.getElementById('batch-salary-panel'));};
