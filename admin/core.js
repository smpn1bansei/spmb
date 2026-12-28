// ============================================================
// ADMIN CORE — SPMB SMPN 1 BANDAR SEIKIJANG
// State bersama, autentikasi & RBAC, kuota dinamis, fullscreen,
// waktu sinkron WIB, modal konfirmasi native <dialog>, & router section.
// ============================================================

(function (global) {
    'use strict';

    firebase.initializeApp(firebaseConfig);
    const db = firebase.firestore();
    const auth = firebase.auth();

    const state = {
        allPendaftar: [],
        allManajemenData: [],
        allPanitia: [],
        currentSeleksiData: [],
        seleksiSortCol: 'default',
        seleksiSortAsc: true,
        currentUserProfile: null, // { role: 'admin' | 'verifikator', email, nama }
        currentSettings: { ...SPMB_CONFIG.defaultPengaturan, kuota: { ...SPMB_CONFIG.kuota }, _exists: false },
        currentHonorTarif: SPMB_CONFIG.tarifVerifikasiDefault,
        currentKoord: { lat: null, lng: null },
        activeSection: 'dashboard'
    };

    function isAdmin() {
        return state.currentUserProfile?.role === 'admin';
    }

    function currentEmail() {
        return state.currentUserProfile?.email || '';
    }

    /**
     * Ambil konfigurasi kuota aktif (dari pengaturan/spmb di Firestore, fallback ke config.js).
     */
    function getKuota() {
        const saved = (state.currentSettings && typeof state.currentSettings.kuota === 'object' && state.currentSettings.kuota) || {};
        const Domisili = Math.max(0, parseInt(saved.Domisili ?? SPMB_CONFIG.kuota.Domisili, 10) || 0);
        const Prestasi = Math.max(0, parseInt(saved.Prestasi ?? SPMB_CONFIG.kuota.Prestasi, 10) || 0);
        const Afirmasi = Math.max(0, parseInt(saved.Afirmasi ?? SPMB_CONFIG.kuota.Afirmasi, 10) || 0);
        const Mutasi = Math.max(0, parseInt(saved.Mutasi ?? SPMB_CONFIG.kuota.Mutasi, 10) || 0);
        return {
            Domisili,
            Prestasi,
            Afirmasi,
            Mutasi,
            total: Domisili + Prestasi + Afirmasi + Mutasi
        };
    }

    // ============================================================
    // NATIVE <dialog> HELPERS + REUSABLE CONFIRMATION MODAL
    // ============================================================
    function openDialog(id) {
        const el = document.getElementById(id);
        if (!el) return;
        if (typeof el.showModal === 'function') {
            if (!el.open) el.showModal();
        } else {
            el.setAttribute('open', '');
        }
    }

    function closeDialog(id) {
        const el = document.getElementById(id);
        if (!el) return;
        if (typeof el.close === 'function') {
            if (el.open) el.close();
        } else {
            el.removeAttribute('open');
        }
    }

    function initDialogLightDismissFallback() {
        if ('closedBy' in HTMLDialogElement.prototype) return;

        const isOutside = (e, dialog) => {
            const r = dialog.getBoundingClientRect();
            return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
        };

        document.querySelectorAll('dialog[closedby="any"]').forEach(dialog => {
            let pressedOutside = false;
            dialog.addEventListener('pointerdown', (e) => {
                pressedOutside = isOutside(e, dialog);
            });
            dialog.addEventListener('pointerup', (e) => {
                if (pressedOutside && isOutside(e, dialog)) dialog.close();
                pressedOutside = false;
            });
        });
    }

    /**
     * Modal konfirmasi native <dialog> (menggantikan window.confirm bawaan browser).
     * Mengembalikan Promise<boolean>.
     */
    function confirmAction({
        title = 'Konfirmasi',
        message = 'Apakah Anda yakin ingin melanjutkan tindakan ini?',
        confirmLabel = 'Ya, Lanjutkan',
        cancelLabel = 'Batal',
        icon = '⚠️',
        tone = 'danger' // 'danger' | 'primary' | 'success'
    } = {}) {
        const dialog = document.getElementById('confirmActionModal');
        if (!dialog) return Promise.resolve(window.confirm(message));

        const iconEl = document.getElementById('confirmActionIcon');
        const titleEl = document.getElementById('confirmActionTitle');
        const msgEl = document.getElementById('confirmActionMsg');
        const cancelBtn = document.getElementById('confirmActionCancelBtn');
        const okBtn = document.getElementById('confirmActionOkBtn');

        const toneMap = {
            danger: {
                iconWrap: 'bg-red-50 text-red-600 border-red-100',
                btn: 'bg-red-600 hover:bg-red-700 text-white'
            },
            primary: {
                iconWrap: 'bg-blue-50 text-blue-700 border-blue-100',
                btn: 'bg-blue-900 hover:bg-blue-800 text-white'
            },
            success: {
                iconWrap: 'bg-emerald-50 text-emerald-700 border-emerald-100',
                btn: 'bg-emerald-600 hover:bg-emerald-700 text-white'
            }
        };
        const style = toneMap[tone] || toneMap.danger;

        if (iconEl) {
            iconEl.textContent = icon;
            iconEl.className = `w-12 h-12 rounded-2xl border flex items-center justify-center text-2xl mx-auto mb-3 ${style.iconWrap}`;
        }
        if (titleEl) titleEl.textContent = title;
        if (msgEl) msgEl.textContent = message;
        if (cancelBtn) cancelBtn.textContent = cancelLabel;
        if (okBtn) {
            okBtn.textContent = confirmLabel;
            okBtn.className = `flex-1 py-2.5 rounded-xl font-semibold text-sm transition ${style.btn}`;
        }

        return new Promise((resolve) => {
            let settled = false;
            const finish = (accepted) => {
                if (settled) return;
                settled = true;
                dialog.removeEventListener('close', onClose);
                okBtn?.removeEventListener('click', onOk);
                cancelBtn?.removeEventListener('click', onCancel);
                dialog.returnValue = '';
                resolve(accepted);
            };
            const onOk = () => {
                dialog.close('confirm');
                finish(true);
            };
            const onCancel = () => {
                dialog.close('cancel');
                finish(false);
            };
            const onClose = () => {
                finish(dialog.returnValue === 'confirm');
            };

            dialog.addEventListener('close', onClose);
            okBtn?.addEventListener('click', onOk);
            cancelBtn?.addEventListener('click', onCancel);

            openDialog('confirmActionModal');
            cancelBtn?.focus();
        });
    }

    // ============================================================
    // FULLSCREEN API TOGGLE
    // ============================================================
    function updateFullscreenButtonUI() {
        const btn = document.getElementById('btnFullscreen');
        const label = document.getElementById('fullscreenLabel');
        const iconEnter = document.getElementById('iconFullscreenEnter');
        const iconExit = document.getElementById('iconFullscreenExit');
        if (!btn) return;

        const active = Boolean(document.fullscreenElement);
        btn.setAttribute('aria-pressed', String(active));
        btn.setAttribute('aria-label', active ? 'Keluar dari layar penuh' : 'Aktifkan layar penuh');
        btn.title = active ? 'Keluar layar penuh (Esc)' : 'Perbesar layar penuh';
        if (label) label.textContent = active ? 'Normal' : 'Layar Penuh';
        iconEnter?.classList.toggle('hidden', active);
        iconExit?.classList.toggle('hidden', !active);
    }

    async function toggleFullscreen() {
        if (!document.fullscreenEnabled) {
            showToast('Browser ini tidak mendukung mode layar penuh.', 'warning');
            return;
        }
        try {
            if (!document.fullscreenElement) {
                await document.documentElement.requestFullscreen();
            } else {
                await document.exitFullscreen();
            }
        } catch (err) {
            showToast('Gagal mengubah mode layar penuh: ' + err.message, 'error');
        }
    }

    // ============================================================
    // TOAST NOTIFICATION (ACCESSIBLE LIVE REGION)
    // ============================================================
    function showToast(message, type = 'info', duration = 4200) {
        const container = document.getElementById('toastContainer');
        if (!container) return;

        const palette = {
            success: { bg: 'bg-emerald-700 border-emerald-600', icon: '✅' },
            error: { bg: 'bg-red-700 border-red-600', icon: '❌' },
            info: { bg: 'bg-slate-900 border-slate-700', icon: 'ℹ️' },
            warning: { bg: 'bg-amber-600 border-amber-500', icon: '⚠️' }
        };
        const style = palette[type] || palette.info;

        const toast = document.createElement('div');
        toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
        toast.className = `${style.bg} border text-white px-4 py-3 rounded-xl shadow-xl text-sm font-medium flex items-start gap-2.5 toast-enter max-w-md`;

        const iconSpan = document.createElement('span');
        iconSpan.setAttribute('aria-hidden', 'true');
        iconSpan.textContent = style.icon;

        const textSpan = document.createElement('span');
        textSpan.className = 'leading-snug';
        textSpan.textContent = message;

        toast.append(iconSpan, textSpan);
        container.appendChild(toast);

        setTimeout(() => {
            toast.classList.remove('toast-enter');
            toast.classList.add('toast-exit');
            setTimeout(() => toast.remove(), 260);
        }, duration);
    }

    // ============================================================
    // BADGE HELPERS
    // ============================================================
    function renderStatusBadge(status) {
        switch (status) {
            case 'Diterima':
            case 'Lulus':
                return '<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">Diterima</span>';
            case 'Ditolak':
            case 'Tidak Lulus':
                return '<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200">Ditolak</span>';
            default:
                return '<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">Terdaftar</span>';
        }
    }

    function renderVerifikasiBadge(verifikasi, isLocked = false) {
        if (isLocked || verifikasi === 'Proses') {
            return '<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">🔄 Sedang Proses</span>';
        }
        if (verifikasi === 'Sudah') {
            return '<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">✅ Terverifikasi</span>';
        }
        return '<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">⏳ Belum</span>';
    }

    // ============================================================
    // DASHBOARD SUMMARY & QUOTA PROGRESS (DINAMIS DARI PENGATURAN)
    // ============================================================
    function updateDashboardStats() {
        const list = state.allPendaftar;
        const kuota = getKuota();
        const total = list.length;
        const proses = list.filter(d => d.verifikasi === 'Proses' || d.lockedBy).length;
        const terverif = list.filter(d => d.verifikasi === 'Sudah').length;
        const lulus = list.filter(d => d.status === 'Diterima' || d.status === 'Lulus').length;
        const ditolak = list.filter(d => d.status === 'Ditolak' || d.status === 'Tidak Lulus').length;

        const setText = (id, val) => {
            const el = document.getElementById(id);
            if (el) el.textContent = val;
        };

        setText('statTotal', total.toLocaleString('id-ID'));
        setText('statProses', proses.toLocaleString('id-ID'));
        setText('statMenunggu', terverif.toLocaleString('id-ID'));
        setText('statLulus', lulus.toLocaleString('id-ID'));
        setText('statTidakLulus', ditolak.toLocaleString('id-ID'));

        setText('dashKuotaDom', kuota.Domisili);
        setText('dashKuotaPres', kuota.Prestasi);
        setText('dashKuotaAfir', kuota.Afirmasi);
        setText('dashKuotaMut', kuota.Mutasi);

        const verifPct = total > 0 ? Math.round((terverif / total) * 100) : 0;
        const lulusPct = kuota.total > 0 ? Math.min(100, Math.round((lulus / kuota.total) * 100)) : 0;
        setText('statTotalSub', `Target kuota ${kuota.total} kursi`);
        setText('statVerifPct', `${verifPct}% dari total pendaftar`);
        setText('statLulusPct', `${lulusPct}% kuota terisi`);

        const jalurMap = [
            { key: 'Domisili', statId: 'statDomisili', barId: 'barDomisili', pctId: 'pctDomisili' },
            { key: 'Prestasi', statId: 'statPrestasi', barId: 'barPrestasi', pctId: 'pctPrestasi' },
            { key: 'Afirmasi', statId: 'statAfirmasi', barId: 'barAfirmasi', pctId: 'pctAfirmasi' },
            { key: 'Mutasi', statId: 'statMutasi', barId: 'barMutasi', pctId: 'pctMutasi' }
        ];

        jalurMap.forEach(({ key, statId, barId, pctId }) => {
            const count = list.filter(d => d.jalurPendaftaran === key).length;
            const q = kuota[key] || 0;
            const pct = q > 0 ? Math.min(100, Math.round((count / q) * 100)) : 0;
            setText(statId, count.toLocaleString('id-ID'));
            setText(pctId, `${pct}%`);
            const bar = document.getElementById(barId);
            if (bar) bar.style.width = `${pct}%`;
        });
    }

    function renderDashboardStatusBadges() {
        const s = state.currentSettings;

        const bDaftar = document.getElementById('dashBadgeDaftar');
        if (bDaftar) {
            bDaftar.textContent = s.pendaftaranDibuka ? '● Pendaftaran Dibuka' : '● Pendaftaran Ditutup';
            bDaftar.className = s.pendaftaranDibuka
                ? 'inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200';
        }

        const bHasil = document.getElementById('dashBadgeHasil');
        if (bHasil) {
            bHasil.textContent = s.tampilkanHasil ? '● Hasil Dipublikasi' : '● Hasil Disembunyikan';
            bHasil.className = s.tampilkanHasil
                ? 'inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200';
        }

        const bMetode = document.getElementById('dashBadgeMetode');
        if (bMetode) {
            bMetode.textContent = s.metodeHasil === 'peringkat' ? '🏆 Daftar Peringkat' : '🔎 Cek per NISN';
            bMetode.className = 'inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200';
        }
    }

    function updateSyncTimestampWIB() {
        const lastSyncEl = document.getElementById('lastSyncLabel');
        if (!lastSyncEl) return;
        try {
            const timeStr = new Date().toLocaleTimeString('id-ID', {
                timeZone: 'Asia/Jakarta',
                hour: '2-digit',
                minute: '2-digit',
                hour12: false
            });
            lastSyncEl.textContent = `${timeStr} WIB`;
        } catch (_) {
            const timeStr = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
            lastSyncEl.textContent = `${timeStr} WIB`;
        }
    }

    // ============================================================
    // FETCH & SYNC ALL DATA (SINGLE SHARED FIRESTORE CACHE)
    // ============================================================
    async function refreshData() {
        const refreshBtn = document.getElementById('btnRefreshTop');
        const refreshIcon = document.getElementById('refreshTopIcon');
        if (refreshBtn) refreshBtn.disabled = true;
        if (refreshIcon) refreshIcon.classList.add('animate-spin');

        try {
            const [pendaftarSnap, settingsData, tarifData, panitiaSnap] = await Promise.all([
                db.collection('pendaftar').get(),
                SPMB.loadSpmbSettings(db),
                SPMB.loadHonorTarif(db),
                db.collection('panitia').get().catch(() => null)
            ]);

            state.allPendaftar = [];
            pendaftarSnap.forEach(doc => state.allPendaftar.push({ id: doc.id, ...doc.data() }));

            state.currentSettings = settingsData;
            state.currentHonorTarif = tarifData;

            state.allPanitia = [];
            if (panitiaSnap) {
                panitiaSnap.forEach(doc => state.allPanitia.push({ id: doc.id, ...doc.data() }));
            }

            const adminMail = SPMB.normalizeEmail(SPMB_CONFIG.adminUtama);
            if (!state.allPanitia.some(p => SPMB.normalizeEmail(p.email || p.id) === adminMail)) {
                state.allPanitia.unshift({
                    id: adminMail,
                    email: adminMail,
                    nama: 'Admin Utama',
                    role: 'admin',
                    aktif: true,
                    _virtual: true
                });
            }

            updateDashboardStats();
            renderDashboardStatusBadges();
            global.loadSeleksiData?.();
            global.loadVerifikatorData?.();
            if (isAdmin()) {
                global.loadManajemenData?.();
                global.renderPengaturanUI?.();
            }
            if (state.activeSection === 'print') {
                global.initCetakView?.();
            }

            updateSyncTimestampWIB();
        } catch (error) {
            console.error('Error fetching data:', error);
            showToast('Gagal memuat data: ' + error.message, 'error');
        } finally {
            if (refreshBtn) refreshBtn.disabled = false;
            if (refreshIcon) refreshIcon.classList.remove('animate-spin');
        }
    }

    function syncLocalItem(docId, updatedItem) {
        const idx = state.allPendaftar.findIndex(d => d.id === docId);
        if (idx !== -1) {
            state.allPendaftar[idx] = { ...state.allPendaftar[idx], ...updatedItem };
        }
        updateDashboardStats();
        global.loadSeleksiData?.();
        global.loadVerifikatorData?.();
        if (isAdmin()) global.loadManajemenData?.();
        if (state.activeSection === 'print') global.initCetakView?.();
    }

    /**
     * Tambahkan pendaftar baru hasil Input Manual langsung ke cache lokal (0 Firestore read tambahan!).
     */
    function addLocalItem(newItem) {
        if (!newItem || !newItem.id) return;
        const idx = state.allPendaftar.findIndex(d => d.id === newItem.id);
        if (idx !== -1) state.allPendaftar[idx] = newItem;
        else state.allPendaftar.push(newItem);

        state.currentSettings.totalPendaftar = state.allPendaftar.length;
        updateDashboardStats();
        global.loadSeleksiData?.();
        global.loadVerifikatorData?.();
        if (isAdmin()) global.loadManajemenData?.();
        updateSyncTimestampWIB();
    }

    // ============================================================
    // SIDEBAR & SECTION ROUTER (NATIVE VIEWS — ZERO IFRAME AUTH BUGS)
    // ============================================================
    function setSidebarOpen(open) {
        const sidebar = document.getElementById('sidebar');
        const overlay = document.getElementById('sidebarOverlay');
        const toggleBtn = document.getElementById('btnToggleSidebar');
        if (!sidebar || !overlay) return;

        sidebar.classList.toggle('open', open);
        overlay.classList.toggle('hidden', !open);
        toggleBtn?.setAttribute('aria-expanded', String(open));
    }

    function toggleSidebar() {
        const sidebar = document.getElementById('sidebar');
        setSidebarOpen(!sidebar?.classList.contains('open'));
    }

    const SECTION_META = {
        dashboard: { title: 'Dashboard', subtitle: 'Ringkasan penerimaan, kuota jalur, dan status publikasi SPMB', nav: 'dashboard' },
        seleksi: { title: 'Kelola Seleksi & Verifikasi', subtitle: 'Kunci data secara atomik, verifikasi berkas, dan perbarui nilai siswa', nav: 'seleksi' },
        'edit-siswa': { title: 'Edit & Verifikasi Peserta', subtitle: 'Perbarui biodata, nilai akademik, kelengkapan berkas, dan status verifikasi siswa', nav: 'seleksi' },
        verifikator: { title: 'Statistik Verifikator & Honor', subtitle: 'Peringkat progres verifikasi dan estimasi honor seluruh panitia', nav: 'verifikator' },
        manajemen: { title: 'Manajemen Data Kelulusan', subtitle: 'Tetapkan status kelulusan per jalur atau hapus data pendaftar', nav: 'manajemen' },
        pengaturan: { title: 'Pengaturan Sistem & Panitia', subtitle: 'Kontrol pendaftaran, kuota jalur, metode hasil, sinkronisasi, dan akun panitia', nav: 'pengaturan' },
        print: { title: 'Pusat Cetak & Export', subtitle: 'Cetak rekap A4, bukti individu, serta ekspor Excel & JSON langsung dari cache (0 read)', nav: 'print' },
        manual: { title: 'Input Manual Panitia', subtitle: 'Tambahkan data calon siswa langsung dari dalam Panel Panitia secara hemat kuota', nav: 'manual' }
    };

    function showSection(section) {
        if ((section === 'manajemen' || section === 'pengaturan') && !isAdmin()) {
            showToast('Menu ini hanya dapat diakses oleh Admin.', 'error');
            return;
        }

        state.activeSection = section;

        document.querySelectorAll('[id^="section-"]').forEach(el => el.classList.add('hidden'));
        document.getElementById(`section-${section}`)?.classList.remove('hidden');

        const meta = SECTION_META[section] || SECTION_META.dashboard;
        document.querySelectorAll('.side-nav-btn').forEach(btn => {
            btn.classList.remove('is-active');
            btn.removeAttribute('aria-current');
        });

        const activeBtn = document.getElementById(`sideNav-${meta.nav}`);
        if (activeBtn) {
            activeBtn.classList.add('is-active');
            activeBtn.setAttribute('aria-current', 'page');
        }

        const titleEl = document.getElementById('pageTitle');
        const subtitleEl = document.getElementById('pageSubtitle');
        if (titleEl) titleEl.textContent = meta.title;
        if (subtitleEl) subtitleEl.textContent = meta.subtitle;

        if (section === 'verifikator') global.loadVerifikatorData?.();
        if (section === 'pengaturan') global.renderPengaturanUI?.();
        if (section === 'print') global.initCetakView?.();
        if (section === 'manual') global.initManualView?.();

        setSidebarOpen(false);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function openJalurSeleksi(jalur) {
        showSection('seleksi');
        const sel = document.getElementById('seleksiJalur');
        if (sel) {
            sel.value = jalur;
            global.loadSeleksiData?.();
        }
    }

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && document.getElementById('sidebar')?.classList.contains('open')) {
            setSidebarOpen(false);
        }
    });

    // ============================================================
    // AUTH & ROLE RESOLUTION (3 ENTITAS)
    // ============================================================
    function applyRoleUI() {
        const adminFlag = isAdmin();
        document.querySelectorAll('[data-admin-only="true"]').forEach(el => {
            el.classList.toggle('hidden', !adminFlag);
        });

        const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
        setTxt('sidebarRoleTitle', adminFlag ? 'Admin SPMB' : 'Verifikator SPMB');
        setTxt('sidebarRoleBadge', adminFlag ? 'Administrator' : 'Verifikator Aktif');
        setTxt('sidebarUserEmail', currentEmail());
        setTxt('sidebarAvatar', currentEmail().charAt(0).toUpperCase() || 'P');

        const pill = document.getElementById('topRolePill');
        if (pill) {
            pill.textContent = adminFlag ? 'Admin' : 'Verifikator';
            pill.className = adminFlag
                ? 'hidden sm:inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-800 border border-blue-200'
                : 'hidden sm:inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200';
        }
    }

    async function logoutAdmin() {
        const confirmed = await confirmAction({
            title: 'Keluar dari Panel Panitia?',
            message: 'Sesi login Anda akan diakhiri. Pastikan seluruh perubahan verifikasi yang sedang dikerjakan sudah disimpan.',
            confirmLabel: 'Ya, Keluar',
            cancelLabel: 'Tetap Masuk',
            icon: '🚪',
            tone: 'danger'
        });
        if (confirmed) {
            await auth.signOut();
            showToast('Anda telah keluar dari Panel Panitia.', 'info');
        }
    }

    function togglePassword() {
        const input = document.getElementById('loginPassword');
        const btn = document.getElementById('btnTogglePassword');
        if (!input || !btn) return;
        const showing = input.type === 'password';
        input.type = showing ? 'text' : 'password';
        btn.setAttribute('aria-pressed', String(showing));
        btn.setAttribute('aria-label', showing ? 'Sembunyikan password' : 'Tampilkan password');
    }

    function initApp() {
        document.querySelectorAll('.js-tahun-ajaran').forEach(el => {
            el.textContent = SPMB_CONFIG.tahunAjaran;
        });

        initDialogLightDismissFallback();

        if (!document.fullscreenEnabled) {
            document.getElementById('btnFullscreen')?.classList.add('hidden');
        } else {
            document.addEventListener('fullscreenchange', updateFullscreenButtonUI);
            updateFullscreenButtonUI();
        }

        const loginForm = document.getElementById('loginForm');
        if (loginForm) {
            loginForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const email = document.getElementById('loginEmail').value.trim();
                const password = document.getElementById('loginPassword').value;
                const btn = document.getElementById('btnLogin');
                const errDiv = document.getElementById('loginError');

                btn.disabled = true;
                btn.textContent = 'Memproses...';
                errDiv.classList.add('hidden');

                try {
                    await auth.signInWithEmailAndPassword(email, password);
                } catch (error) {
                    let msg = 'Gagal masuk. ';
                    switch (error.code) {
                        case 'auth/user-not-found': msg += 'Akun tidak ditemukan.'; break;
                        case 'auth/wrong-password': msg += 'Password salah.'; break;
                        case 'auth/invalid-email': msg += 'Format email tidak valid.'; break;
                        case 'auth/too-many-requests': msg += 'Terlalu banyak percobaan. Coba lagi nanti.'; break;
                        case 'auth/invalid-credential': msg += 'Email atau password salah.'; break;
                        default: msg += error.message;
                    }
                    errDiv.textContent = msg;
                    errDiv.classList.remove('hidden');
                    btn.disabled = false;
                    btn.textContent = 'Masuk ke Panel';
                }
            });
        }

        auth.onAuthStateChanged(async (user) => {
            const btn = document.getElementById('btnLogin');
            const errDiv = document.getElementById('loginError');

            if (!user) {
                state.currentUserProfile = null;
                document.getElementById('loginPage')?.classList.remove('hidden');
                document.getElementById('dashboardPage')?.classList.add('hidden');
                if (btn) {
                    btn.disabled = false;
                    btn.textContent = 'Masuk ke Panel';
                }
                return;
            }

            const profile = await SPMB.resolvePanitiaRole(db, user);
            if (!profile) {
                await auth.signOut();
                if (errDiv) {
                    errDiv.textContent = 'Akun ini belum terdaftar sebagai Admin atau Verifikator aktif. Hubungi Admin SPMB.';
                    errDiv.classList.remove('hidden');
                }
                return;
            }

            state.currentUserProfile = profile;
            applyRoleUI();

            document.getElementById('loginPage')?.classList.add('hidden');
            document.getElementById('dashboardPage')?.classList.remove('hidden');
            const emailEl = document.getElementById('adminEmail');
            const avatarEl = document.getElementById('adminAvatar');
            if (emailEl) emailEl.textContent = profile.email;
            if (avatarEl) avatarEl.textContent = profile.email.charAt(0).toUpperCase();

            await refreshData();
        });
    }

    global.AdminApp = {
        db,
        auth,
        state,
        isAdmin,
        currentEmail,
        getKuota,
        showToast,
        refreshData,
        syncLocalItem,
        addLocalItem,
        showSection,
        openJalurSeleksi,
        toggleFullscreen,
        confirmAction,
        renderStatusBadge,
        renderVerifikasiBadge,
        updateDashboardStats,
        renderDashboardStatusBadges,
        openDialog,
        closeDialog
    };

    global.showToast = showToast;
    global.refreshData = refreshData;
    global.showSection = showSection;
    global.openJalurSeleksi = openJalurSeleksi;
    global.toggleFullscreen = toggleFullscreen;
    global.toggleSidebar = toggleSidebar;
    global.logoutAdmin = logoutAdmin;
    global.togglePassword = togglePassword;

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initApp);
    } else {
        initApp();
    }
})(window);
