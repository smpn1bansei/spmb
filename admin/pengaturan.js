// ============================================================
// MODUL PENGATURAN SISTEM & PANITIA (KHUSUS ADMIN)
// Kontrol pendaftaran, kuota jalur, publikasi hasil, sinkronisasi, & RBAC.
// ============================================================

(function (global) {
    'use strict';

    function getApp() {
        return global.AdminApp;
    }

    function updateKuotaTotalPreview() {
        const readInt = (id) => Math.max(0, parseInt(document.getElementById(id)?.value, 10) || 0);
        const total = readInt('setKuotaDomisili') + readInt('setKuotaPrestasi') + readInt('setKuotaAfirmasi') + readInt('setKuotaMutasi');
        const el = document.getElementById('setKuotaTotalDisplay');
        if (el) el.textContent = `${total.toLocaleString('id-ID')} Kursi`;
    }

    function renderPengaturanUI() {
        const app = getApp();
        if (!app?.isAdmin()) return;
        const s = app.state.currentSettings;
        const kuota = app.getKuota();

        const chkDaftar = document.getElementById('setPendaftaranDibuka');
        const chkHasil = document.getElementById('setTampilkanHasil');
        const tarifInput = document.getElementById('setTarifVerifikasi');
        if (chkDaftar) chkDaftar.checked = Boolean(s.pendaftaranDibuka);
        if (chkHasil) chkHasil.checked = Boolean(s.tampilkanHasil);

        const metodeVal = s.metodeHasil === 'peringkat' ? 'peringkat' : 'nisn';
        const radio = document.querySelector(`input[name="setMetodeHasil"][value="${metodeVal}"]`);
        if (radio) radio.checked = true;
        if (tarifInput) tarifInput.value = app.state.currentHonorTarif;

        const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
        setVal('setKuotaDomisili', kuota.Domisili);
        setVal('setKuotaPrestasi', kuota.Prestasi);
        setVal('setKuotaAfirmasi', kuota.Afirmasi);
        setVal('setKuotaMutasi', kuota.Mutasi);
        updateKuotaTotalPreview();

        renderPanitiaTable();
    }

    async function saveSystemSettings(e) {
        e.preventDefault();
        const app = getApp();
        if (!app.isAdmin()) return;

        const btn = document.getElementById('btnSaveSettings');
        btn.disabled = true;
        btn.textContent = 'Menyimpan...';

        const pendaftaranDibuka = document.getElementById('setPendaftaranDibuka').checked;
        const tampilkanHasil = document.getElementById('setTampilkanHasil').checked;
        const metodeHasil = document.querySelector('input[name="setMetodeHasil"]:checked')?.value || 'nisn';
        const tarifVerifikasi = Math.max(0, parseInt(document.getElementById('setTarifVerifikasi').value, 10) || 0);

        const readKuota = (id) => Math.max(0, Math.min(5000, parseInt(document.getElementById(id)?.value, 10) || 0));
        const kuotaDom = readKuota('setKuotaDomisili');
        const kuotaPres = readKuota('setKuotaPrestasi');
        const kuotaAfir = readKuota('setKuotaAfirmasi');
        const kuotaMut = readKuota('setKuotaMutasi');
        const kuotaObj = {
            Domisili: kuotaDom,
            Prestasi: kuotaPres,
            Afirmasi: kuotaAfir,
            Mutasi: kuotaMut,
            total: kuotaDom + kuotaPres + kuotaAfir + kuotaMut
        };

        try {
            const batch = app.db.batch();
            batch.set(app.db.collection('pengaturan').doc('spmb'), {
                pendaftaranDibuka,
                tampilkanHasil,
                metodeHasil,
                kuota: kuotaObj,
                totalPendaftar: app.state.allPendaftar.length,
                updatedAt: new Date().toISOString(),
                updatedBy: app.currentEmail()
            }, { merge: true });

            batch.set(app.db.collection('pengaturan').doc('honor'), {
                tarifVerifikasi,
                updatedAt: new Date().toISOString(),
                updatedBy: app.currentEmail()
            }, { merge: true });

            await batch.commit();

            app.state.currentSettings = {
                ...app.state.currentSettings,
                pendaftaranDibuka,
                tampilkanHasil,
                metodeHasil,
                kuota: kuotaObj,
                totalPendaftar: app.state.allPendaftar.length,
                _exists: true
            };
            app.state.currentHonorTarif = tarifVerifikasi;
            app.updateDashboardStats();
            app.renderDashboardStatusBadges();
            global.loadVerifikatorData?.();
            global.loadManajemenData?.();
            app.showToast('Pengaturan sistem & kuota jalur berhasil disimpan!', 'success');
        } catch (err) {
            console.error('Save settings error:', err);
            app.showToast('Gagal menyimpan pengaturan: ' + err.message, 'error');
        } finally {
            btn.disabled = false;
            btn.textContent = '💾 Simpan Pengaturan';
        }
    }

    async function syncAllPublicData() {
        const app = getApp();
        if (!app.isAdmin()) return;
        const list = app.state.allPendaftar;
        const ok = await app.confirmAction({
            title: 'Sinkronkan Data Publik?',
            message: `Sinkronkan ${list.length} data pendaftar ke koleksi publik (hasil_seleksi & nisn_terdaftar) serta perbarui total pendaftar dan kuota?`,
            confirmLabel: 'Ya, Sinkronkan',
            cancelLabel: 'Batal',
            icon: '🔄',
            tone: 'primary'
        });
        if (!ok) return;

        const btn = document.getElementById('btnSyncPublic');
        btn.disabled = true;
        btn.textContent = '⏳ Menyinkronkan...';

        try {
            const CHUNK = 120;
            for (let i = 0; i < list.length; i += CHUNK) {
                const slice = list.slice(i, i + CHUNK);
                const batch = app.db.batch();
                slice.forEach(item => {
                    const docKey = String(item.nisn || item.id).trim();
                    const pub = SPMB.buildPublicSelectionDoc(item);
                    batch.set(app.db.collection('hasil_seleksi').doc(docKey), pub);
                    batch.set(app.db.collection('nisn_terdaftar').doc(docKey), { terdaftar: true });
                    batch.update(app.db.collection('pendaftar').doc(item.id), {
                        skorAkhir: pub.skorAkhir,
                        namaLengkap_lower: pub.namaLengkap_lower
                    });
                });
                await batch.commit();
            }

            const kuotaObj = app.getKuota();
            await app.db.collection('pengaturan').doc('spmb').set({
                pendaftaranDibuka: app.state.currentSettings.pendaftaranDibuka,
                tampilkanHasil: app.state.currentSettings.tampilkanHasil,
                metodeHasil: app.state.currentSettings.metodeHasil,
                kuota: kuotaObj,
                totalPendaftar: list.length,
                updatedAt: new Date().toISOString(),
                updatedBy: app.currentEmail()
            }, { merge: true });

            app.state.currentSettings.totalPendaftar = list.length;
            app.state.currentSettings._exists = true;
            app.showToast(`Sinkronisasi ${list.length} data berhasil!`, 'success');
        } catch (err) {
            console.error('Sync error:', err);
            app.showToast('Gagal menyinkronkan: ' + err.message + ' (Pastikan firestore.rules terbaru sudah di-Publish)', 'error', 7000);
        } finally {
            btn.disabled = false;
            btn.textContent = '🔄 Sinkronkan Data Publik & Total Pendaftar';
        }
    }

    function renderPanitiaTable() {
        const app = getApp();
        const tbody = document.getElementById('panitiaTableBody');
        if (!tbody) return;
        const adminMain = SPMB.normalizeEmail(SPMB_CONFIG.adminUtama);

        tbody.innerHTML = app.state.allPanitia.map(p => {
            const email = SPMB.normalizeEmail(p.email || p.id);
            const isBootstrap = email === adminMain;
            const roleBadge = p.role === 'admin'
                ? '<span class="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200">Admin</span>'
                : '<span class="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">Verifikator</span>';
            const statusBadge = p.aktif
                ? '<span class="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">Aktif</span>'
                : '<span class="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-500 border border-slate-200">Nonaktif</span>';

            const actions = isBootstrap
                ? '<span class="text-xs text-slate-400 italic">Admin Utama</span>'
                : `
                    <div class="flex items-center justify-center gap-2">
                        <button type="button" onclick="togglePanitiaAktif('${SPMB.escapeHtml(email)}', ${!p.aktif})" class="px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${p.aktif ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100' : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'}">${p.aktif ? 'Nonaktifkan' : 'Aktifkan'}</button>
                        <button type="button" onclick="hapusPanitia('${SPMB.escapeHtml(email)}')" class="px-2.5 py-1 rounded-lg text-xs font-semibold bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 transition">Hapus</button>
                    </div>
                `;

            return `
                <tr class="table-row transition">
                    <td class="px-4 py-3.5 font-semibold text-slate-800">${SPMB.escapeHtml(p.nama || email)}</td>
                    <td class="px-4 py-3.5 font-mono text-xs text-slate-600">${SPMB.escapeHtml(email)}</td>
                    <td class="px-4 py-3.5 text-center">${roleBadge}</td>
                    <td class="px-4 py-3.5 text-center">${statusBadge}</td>
                    <td class="px-4 py-3.5 text-center">${actions}</td>
                </tr>
            `;
        }).join('');
    }

    async function savePanitia(e) {
        e.preventDefault();
        const app = getApp();
        if (!app.isAdmin()) return;
        const email = SPMB.normalizeEmail(document.getElementById('panitiaEmailInput').value);
        const nama = document.getElementById('panitiaNamaInput').value.trim();
        const role = document.getElementById('panitiaRoleInput').value;

        if (!email || !nama) return;
        try {
            await app.db.collection('panitia').doc(email).set({
                email,
                nama,
                role,
                aktif: true,
                updatedAt: new Date().toISOString()
            }, { merge: true });
            document.getElementById('addPanitiaForm').reset();
            app.showToast(`Panitia ${email} (${role}) berhasil disimpan.`, 'success');
            await app.refreshData();
        } catch (err) {
            app.showToast('Gagal menyimpan panitia: ' + err.message, 'error');
        }
    }

    async function togglePanitiaAktif(email, nextAktif) {
        const app = getApp();
        if (!app.isAdmin()) return;
        try {
            await app.db.collection('panitia').doc(email).update({
                aktif: nextAktif,
                updatedAt: new Date().toISOString()
            });
            app.showToast(`Status panitia ${email} diperbarui.`, 'success');
            await app.refreshData();
        } catch (err) {
            app.showToast('Gagal memperbarui panitia: ' + err.message, 'error');
        }
    }

    async function hapusPanitia(email) {
        const app = getApp();
        if (!app.isAdmin()) return;
        const ok = await app.confirmAction({
            title: 'Hapus Akun Panitia?',
            message: `Hapus ${email} dari daftar panitia aktif? Akun tersebut tidak akan bisa mengakses Panel Panitia lagi.`,
            confirmLabel: 'Ya, Hapus',
            cancelLabel: 'Batal',
            icon: '🗑️',
            tone: 'danger'
        });
        if (!ok) return;
        try {
            await app.db.collection('panitia').doc(email).delete();
            app.showToast(`Panitia ${email} dihapus.`, 'success');
            await app.refreshData();
        } catch (err) {
            app.showToast('Gagal menghapus panitia: ' + err.message, 'error');
        }
    }

    global.updateKuotaTotalPreview = updateKuotaTotalPreview;
    global.renderPengaturanUI = renderPengaturanUI;
    global.saveSystemSettings = saveSystemSettings;
    global.syncAllPublicData = syncAllPublicData;
    global.savePanitia = savePanitia;
    global.togglePanitiaAktif = togglePanitiaAktif;
    global.hapusPanitia = hapusPanitia;
})(window);
