// ============================================================
// MODUL MANAJEMEN DATA KELULUSAN (KHUSUS ADMIN)
// Penetapan status kelulusan tanpa menimpa verifikator & hapus atomik.
// ============================================================

(function (global) {
    'use strict';

    let deleteTargetId = null;

    function getApp() {
        return global.AdminApp;
    }

    function updateManajemenStats(data, jalur) {
        const app = getApp();
        const kuotaMap = app?.getKuota ? app.getKuota() : SPMB_CONFIG.kuota;
        const kuota = kuotaMap[jalur] || 0;
        let lulus = 0, tidakLulus = 0, terdaftar = 0;
        data.forEach(item => {
            if (item.status === 'Diterima' || item.status === 'Lulus') lulus++;
            else if (item.status === 'Ditolak' || item.status === 'Tidak Lulus') tidakLulus++;
            else terdaftar++;
        });

        const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
        setTxt('statManajemenKuota', kuota);
        setTxt('statManajemenLulus', lulus);
        setTxt('statManajemenTerdaftar', terdaftar);
        setTxt('statManajemenTidakLulus', tidakLulus);
    }

    function loadManajemenData() {
        const app = getApp();
        if (!app?.isAdmin()) return;

        const jalur = document.getElementById('filterJalurManajemen')?.value || '';
        const tbody = document.getElementById('manajemenTableBody');
        const statsCard = document.getElementById('manajemenStatsCard');
        const searchInput = document.getElementById('manajemenSearchInput');
        if (!tbody) return;

        if (!jalur) {
            tbody.innerHTML = '<tr><td colspan="6" class="px-6 py-12 text-center text-slate-400">Pilih Jalur Pendaftaran untuk memuat data kelulusan.</td></tr>';
            statsCard?.classList.add('hidden');
            app.state.allManajemenData = [];
            return;
        }

        const filteredByJalur = app.state.allPendaftar.filter(doc => doc.jalurPendaftaran === jalur);
        app.state.allManajemenData = SPMB.sortApplicantsByJalur(filteredByJalur, jalur);
        updateManajemenStats(app.state.allManajemenData, jalur);
        statsCard?.classList.remove('hidden');

        if (searchInput) searchInput.value = '';
        renderManajemenTable(app.state.allManajemenData);
    }

    function renderManajemenTable(data) {
        const app = getApp();
        const tbody = document.getElementById('manajemenTableBody');
        const jalur = document.getElementById('filterJalurManajemen')?.value || '';
        if (!tbody) return;

        if (data.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" class="px-6 py-12 text-center text-slate-400">Tidak ada data pendaftar ditemukan.</td></tr>';
            return;
        }

        tbody.innerHTML = data.map((item, index) => {
            const safeId = SPMB.escapeHtml(item.id);
            const statusBadge = `
                <div class="flex flex-col gap-1 items-center justify-center">
                    ${app.renderVerifikasiBadge(item.verifikasi, Boolean(item.lockedBy))}
                    ${app.renderStatusBadge(item.status)}
                </div>
            `;

            let skorHtml = '';
            if (jalur === 'Prestasi') {
                const skorPres = SPMB.calculateFinalScore('Prestasi', 0, item.rataRapor, item.poinSertifikat).toFixed(2);
                skorHtml = `
                    <div class="font-bold text-blue-800 text-base tabular-nums">${SPMB.escapeHtml(skorPres)}</div>
                    <div class="text-[11px] text-slate-500 mt-0.5">Rapor: ${SPMB.escapeHtml(item.rataRapor || 0)} · Sertif: ${SPMB.escapeHtml(item.poinSertifikat || 0)}</div>
                    <div class="text-[11px] text-indigo-700 font-semibold mt-0.5">TKA: ${SPMB.escapeHtml(item.tkaTotal || 0)} · SKL: ${SPMB.escapeHtml(item.rataIjazah || 0)}</div>
                `;
            } else {
                const skorDom = SPMB.calculateFinalScore(jalur, (item.skor?.jarak || 0) + (item.skor?.usia || 0), 0, 0).toFixed(2);
                skorHtml = `
                    <div class="font-bold text-blue-800 text-base tabular-nums">${SPMB.escapeHtml(skorDom)}</div>
                    <div class="text-[11px] text-slate-500 mt-0.5">Jarak: ${SPMB.escapeHtml(Number(item.skor?.jarak || 0).toFixed(2))} · Usia: ${SPMB.escapeHtml(item.skor?.usia || 0)}</div>
                    <div class="text-[11px] text-emerald-700 font-semibold mt-0.5">SKL: ${SPMB.escapeHtml(item.rataIjazah || 0)}</div>
                `;
            }

            return `
            <tr class="table-row transition">
                <td class="px-5 py-4 text-center font-bold text-slate-600 tabular-nums">${index + 1}</td>
                <td class="px-5 py-4">
                    <div class="font-semibold text-slate-900">${SPMB.escapeHtml(item.namaLengkap || '-')}</div>
                    <div class="text-xs text-slate-500 font-mono mt-0.5">NISN: ${SPMB.escapeHtml(item.nisn || '-')}</div>
                </td>
                <td class="px-5 py-4 text-slate-600">${SPMB.escapeHtml(item.asalSekolah || '-')}</td>
                <td class="px-5 py-4 text-center leading-tight">${skorHtml}</td>
                <td class="px-5 py-4 text-center" id="status-badge-${safeId}">${statusBadge}</td>
                <td class="px-5 py-4 text-center">
                    <div class="flex items-center justify-center gap-2">
                        <label class="visually-hidden" for="statusSelect-${safeId}">Ubah status kelulusan ${SPMB.escapeHtml(item.namaLengkap || '')}</label>
                        <select id="statusSelect-${safeId}" onchange="quickChangeStatus('${safeId}', this.value)" class="text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 focus:ring-2 focus:ring-blue-500 outline-none bg-white font-semibold text-slate-700 cursor-pointer">
                            <option value="terdaftar" ${(!item.status || item.status === 'terdaftar') ? 'selected' : ''}>Terdaftar</option>
                            <option value="Diterima" ${(item.status === 'Diterima' || item.status === 'Lulus') ? 'selected' : ''}>Diterima</option>
                            <option value="Ditolak" ${(item.status === 'Ditolak' || item.status === 'Tidak Lulus') ? 'selected' : ''}>Ditolak</option>
                        </select>
                        <button type="button" onclick="confirmDeleteById('${safeId}')" class="p-2 text-red-600 hover:bg-red-50 border border-transparent hover:border-red-200 rounded-lg transition" title="Hapus Data" aria-label="Hapus data ${SPMB.escapeHtml(item.namaLengkap || '')}">
                            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                        </button>
                    </div>
                </td>
            </tr>`;
        }).join('');
    }

    function filterManajemenTable() {
        const app = getApp();
        const query = (document.getElementById('manajemenSearchInput')?.value || '').toLowerCase();
        const filtered = app.state.allManajemenData.filter(item =>
            (item.namaLengkap && item.namaLengkap.toLowerCase().includes(query)) ||
            (item.nisn && item.nisn.includes(query))
        );
        renderManajemenTable(filtered);
    }

    async function quickChangeStatus(docId, newStatus) {
        const app = getApp();
        if (!app.isAdmin()) {
            app.showToast('Hanya Admin yang dapat mengubah status kelulusan.', 'error');
            return;
        }
        try {
            const item = app.state.allPendaftar.find(d => d.id === docId);
            const publicKey = String(item?.nisn || docId).trim();
            const updatedFull = { ...item, status: newStatus, statusUpdatedBy: app.currentEmail() };
            const batch = app.db.batch();
            batch.update(app.db.collection('pendaftar').doc(docId), {
                status: newStatus,
                statusUpdatedBy: app.currentEmail(),
                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
            });
            batch.set(app.db.collection('hasil_seleksi').doc(publicKey), SPMB.buildPublicSelectionDoc(updatedFull), { merge: true });
            await batch.commit();

            if (item) item.status = newStatus;
            const badgeCell = document.getElementById(`status-badge-${docId}`);
            if (badgeCell && item) {
                badgeCell.innerHTML = `
                    <div class="flex flex-col gap-1 items-center justify-center">
                        ${app.renderVerifikasiBadge(item.verifikasi, Boolean(item.lockedBy))}
                        ${app.renderStatusBadge(newStatus)}
                    </div>
                `;
            }
            app.updateDashboardStats();
            updateManajemenStats(app.state.allManajemenData, document.getElementById('filterJalurManajemen').value);
            app.showToast('Status kelulusan berhasil diubah (verifikator tidak tertimpa).', 'success');
        } catch (error) {
            console.error('Error updating status:', error);
            app.showToast('Gagal mengubah status: ' + error.message, 'error');
        }
    }

    async function confirmDeleteById(docId) {
        const app = getApp();
        if (!app.isAdmin()) {
            app.showToast('Hanya Admin yang dapat menghapus data.', 'error');
            return;
        }
        const item = app.state.allPendaftar.find(d => d.id === docId);
        const ok = await app.confirmAction({
            title: 'Konfirmasi Hapus Data',
            message: `Apakah Anda yakin ingin menghapus data '${item?.namaLengkap || docId}' secara permanen? Tindakan ini tidak dapat dibatalkan.`,
            confirmLabel: 'Ya, Hapus',
            cancelLabel: 'Batal',
            icon: '⚠️',
            tone: 'danger'
        });
        if (!ok) return;
        deleteTargetId = docId;
        await executeDeleteData();
    }

    function closeConfirmDelete() {
        deleteTargetId = null;
        getApp().closeDialog('confirmActionModal');
    }

    async function executeDeleteData() {
        const app = getApp();
        if (!deleteTargetId || !app.isAdmin()) return;
        const docId = deleteTargetId;
        const item = app.state.allPendaftar.find(d => d.id === docId);
        deleteTargetId = null;

        try {
            const publicKey = String(item?.nisn || docId).trim();
            const batch = app.db.batch();
            batch.delete(app.db.collection('pendaftar').doc(docId));
            batch.delete(app.db.collection('hasil_seleksi').doc(publicKey));
            batch.delete(app.db.collection('nisn_terdaftar').doc(publicKey));
            if (app.state.currentSettings._exists) {
                batch.update(app.db.collection('pengaturan').doc('spmb'), {
                    totalPendaftar: Math.max(0, app.state.allPendaftar.length - 1)
                });
            }
            await batch.commit();

            app.state.allPendaftar = app.state.allPendaftar.filter(i => i.id !== docId);
            app.state.allManajemenData = app.state.allManajemenData.filter(i => i.id !== docId);
            renderManajemenTable(app.state.allManajemenData);
            updateManajemenStats(app.state.allManajemenData, document.getElementById('filterJalurManajemen').value);
            app.updateDashboardStats();
            global.loadSeleksiData?.();
            global.loadVerifikatorData?.();
            app.showToast(`Data ${item?.namaLengkap || docId} berhasil dihapus.`, 'success');
        } catch (error) {
            console.error('Error deleting document:', error);
            app.showToast('Gagal menghapus data: ' + error.message, 'error');
        }
    }

    global.loadManajemenData = loadManajemenData;
    global.filterManajemenTable = filterManajemenTable;
    global.quickChangeStatus = quickChangeStatus;
    global.confirmDeleteById = confirmDeleteById;
    global.closeConfirmDelete = closeConfirmDelete;
    global.executeDeleteData = executeDeleteData;
})(window);
