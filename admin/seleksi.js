// ============================================================
// MODUL KELOLA SELEKSI — SPMB SMPN 1 BANDAR SEIKIJANG
// Sortable table aksesibel (Intl.Collator + aria-sort), penguncian
// atomik antar verifikator (Firestore Transaction), modal Edit & Detail.
// ============================================================

(function (global) {
    'use strict';

    const collator = new Intl.Collator('id', { numeric: true, sensitivity: 'base' });
    let editSertifikatCount = 0;

    function getApp() {
        return global.AdminApp;
    }

    // ============================================================
    // SORTABLE TABLE (ARIA-SORT + LIVE STATUS ANNOUNCEMENT)
    // ============================================================
    function updateSortHeaderAria() {
        const { state } = getApp();
        const thead = document.getElementById('seleksiTableHead');
        if (!thead) return;

        thead.querySelectorAll('th[data-sort-col]').forEach(th => {
            const col = th.getAttribute('data-sort-col');
            if (col === state.seleksiSortCol) {
                th.setAttribute('aria-sort', state.seleksiSortAsc ? 'ascending' : 'descending');
            } else {
                th.removeAttribute('aria-sort');
            }
        });
    }

    function sortSeleksi(col, labelText) {
        const { state } = getApp();
        if (state.seleksiSortCol === col) {
            state.seleksiSortAsc = !state.seleksiSortAsc;
        } else {
            state.seleksiSortCol = col;
            state.seleksiSortAsc = true;
        }
        updateSortHeaderAria();
        renderSeleksiTableBody();

        const statusEl = document.getElementById('seleksiSortStatus');
        if (statusEl) {
            const dir = state.seleksiSortAsc ? 'naik' : 'turun';
            statusEl.textContent = `Tabel diurutkan berdasarkan ${labelText || col}, urutan ${dir}.`;
        }
    }

    function loadSeleksiData() {
        const { state } = getApp();
        const jalur = document.getElementById('seleksiJalur')?.value || '';
        const tbody = document.getElementById('seleksiTableBody');
        const countEl = document.getElementById('seleksiResultCount');
        if (!tbody) return;

        if (!jalur) {
            tbody.innerHTML = '<tr><td colspan="6" class="px-6 py-12 text-center text-slate-400">Pilih Jalur Pendaftaran untuk memuat data verifikasi.</td></tr>';
            state.currentSeleksiData = [];
            if (countEl) countEl.textContent = '';
            return;
        }

        const filteredByJalur = state.allPendaftar.filter(doc => doc.jalurPendaftaran === jalur);
        const sorted = SPMB.sortApplicantsByJalur(filteredByJalur, jalur);
        sorted.forEach((r, idx) => { r._rank = idx + 1; });

        state.currentSeleksiData = sorted;
        state.seleksiSortCol = 'default';
        state.seleksiSortAsc = true;
        updateSortHeaderAria();
        renderSeleksiTableBody();
    }

    function renderSeleksiTableBody() {
        const app = getApp();
        const { state } = app;
        const input = (document.getElementById('searchSeleksi')?.value || '').toLowerCase();
        const filterVerif = document.getElementById('seleksiFilterVerif')?.value || '';
        const tbody = document.getElementById('seleksiTableBody');
        const countEl = document.getElementById('seleksiResultCount');
        if (!tbody) return;

        const myEmail = app.currentEmail();

        let filtered = state.currentSeleksiData.filter(d => {
            const nisn = (d.nisn || '').toLowerCase();
            const nama = (d.namaLengkap || '').toLowerCase();
            const sekolah = (d.asalSekolah || '').toLowerCase();
            const matchSearch = !input || nisn.includes(input) || nama.includes(input) || sekolah.includes(input);
            if (!matchSearch) return false;

            if (!filterVerif) return true;
            if (filterVerif === 'MILIK_SAYA') return SPMB.normalizeEmail(d.lockedBy) === myEmail;
            return (d.verifikasi || 'Belum') === filterVerif;
        });

        if (state.seleksiSortCol !== 'default') {
            const factor = state.seleksiSortAsc ? 1 : -1;
            filtered.sort((a, b) => {
                const valA = a[state.seleksiSortCol] || '';
                const valB = b[state.seleksiSortCol] || '';
                if (typeof valA === 'number' && typeof valB === 'number') {
                    return factor * (valA - valB);
                }
                return factor * collator.compare(String(valA), String(valB));
            });
        } else {
            filtered.sort((a, b) => state.seleksiSortAsc ? a._rank - b._rank : b._rank - a._rank);
        }

        if (countEl) {
            countEl.textContent = `Menampilkan ${filtered.length} dari ${state.currentSeleksiData.length} pendaftar`;
        }

        if (filtered.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" class="px-6 py-12 text-center text-slate-400">Tidak ada data pendaftar yang cocok dengan filter.</td></tr>';
            return;
        }

        const adminFlag = app.isAdmin();

        tbody.innerHTML = filtered.map(d => {
            const lockedBy = SPMB.normalizeEmail(d.lockedBy);
            const isLocked = lockedBy !== '';
            const isLockedByMe = isLocked && lockedBy === myEmail;
            const isLockedByOther = isLocked && lockedBy !== myEmail;
            const safeId = SPMB.escapeHtml(d.id);

            let lockMetaHtml = '';
            if (isLocked) {
                lockMetaHtml = `<div class="text-[11px] text-blue-700 font-medium mt-1">🔒 ${SPMB.escapeHtml(lockedBy)}</div>`;
            } else if (d.verifikasi === 'Sudah' && d.verifikator) {
                lockMetaHtml = `<div class="text-[11px] text-slate-400 mt-1">oleh ${SPMB.escapeHtml(d.verifikator)}</div>`;
            }

            let actionButtons = '';
            if (isLockedByOther && !adminFlag) {
                actionButtons = `
                    <button type="button" disabled class="px-3 py-1.5 bg-slate-100 text-slate-400 border border-slate-200 rounded-lg text-xs font-semibold cursor-not-allowed" title="Sedang diproses oleh ${SPMB.escapeHtml(lockedBy)}">
                        🔒 Dikunci
                    </button>
                `;
            } else if (isLockedByMe) {
                actionButtons = `
                    <button type="button" onclick="openLockedEdit('${safeId}')" class="px-3 py-1.5 bg-blue-700 text-white hover:bg-blue-800 rounded-lg text-xs font-semibold transition">✏️ Lanjut Edit</button>
                    <button type="button" onclick="releaseLock('${safeId}')" class="px-2.5 py-1.5 bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 rounded-lg text-xs font-semibold transition" title="Lepas kunci">🔓 Lepas</button>
                `;
            } else if (isLockedByOther && adminFlag) {
                actionButtons = `
                    <button type="button" onclick="openLockedEdit('${safeId}')" class="px-3 py-1.5 bg-blue-50 text-blue-800 border border-blue-200 hover:bg-blue-100 rounded-lg text-xs font-semibold transition">✏️ Edit</button>
                    <button type="button" onclick="releaseLock('${safeId}')" class="px-2.5 py-1.5 bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 rounded-lg text-xs font-semibold transition" title="Lepas kunci verifikator (Admin)">🔓 Lepas Kunci</button>
                `;
            } else {
                const labelBtn = d.verifikasi === 'Sudah' ? '🔒 Ambil & Edit' : '🔒 Ambil & Proses';
                actionButtons = `
                    <button type="button" onclick="claimAndEdit('${safeId}')" class="px-3 py-1.5 bg-blue-50 text-blue-800 border border-blue-200 hover:bg-blue-100 rounded-lg text-xs font-semibold transition">${labelBtn}</button>
                `;
            }

            return `
            <tr class="table-row transition">
                <td class="px-4 py-3.5 text-center font-bold text-slate-600 tabular-nums">${d._rank}</td>
                <td class="px-4 py-3.5 font-mono text-xs font-semibold text-slate-700">${SPMB.escapeHtml(d.nisn || '-')}</td>
                <td class="px-4 py-3.5 font-semibold text-slate-900">${SPMB.escapeHtml(d.namaLengkap || '-')}</td>
                <td class="px-4 py-3.5 text-slate-600">${SPMB.escapeHtml(d.asalSekolah || '-')}</td>
                <td class="px-4 py-3.5 text-center">
                    <div class="flex flex-col items-center justify-center">
                        ${app.renderVerifikasiBadge(d.verifikasi, isLocked)}
                        ${lockMetaHtml}
                    </div>
                </td>
                <td class="px-4 py-3.5 text-center">
                    <div class="flex flex-wrap items-center justify-center gap-1.5">
                        ${actionButtons}
                        <button type="button" onclick="showDetailById('${safeId}')" class="px-2.5 py-1.5 bg-slate-100 text-slate-700 hover:bg-slate-200 rounded-lg text-xs font-semibold transition" title="Lihat detail lengkap" aria-label="Lihat detail ${SPMB.escapeHtml(d.namaLengkap || d.nisn || '')}">👁</button>
                    </div>
                </td>
            </tr>`;
        }).join('');
    }

    // ============================================================
    // CONCURRENCY LOCKING (ATOMIC FIRESTORE TRANSACTION)
    // ============================================================
    async function claimAndEdit(docId) {
        const app = getApp();
        const myEmail = app.currentEmail();
        const docRef = app.db.collection('pendaftar').doc(docId);

        try {
            let latestData = null;
            await app.db.runTransaction(async (tx) => {
                const snap = await tx.get(docRef);
                if (!snap.exists) throw new Error('Data siswa tidak ditemukan.');
                const data = snap.data();
                const existingLock = SPMB.normalizeEmail(data.lockedBy);

                if (existingLock && existingLock !== myEmail && !app.isAdmin()) {
                    throw new Error(`Data sudah diambil dan sedang diproses oleh ${existingLock}`);
                }

                const nowIso = new Date().toISOString();
                tx.update(docRef, {
                    lockedBy: myEmail,
                    lockedAt: nowIso,
                    verifikasi: 'Proses'
                });
                latestData = { id: snap.id, ...data, lockedBy: myEmail, lockedAt: nowIso, verifikasi: 'Proses' };
            });

            try {
                const publicKey = String(latestData.nisn || docId).trim();
                await app.db.collection('hasil_seleksi').doc(publicKey).set(SPMB.buildPublicSelectionDoc(latestData), { merge: true });
            } catch (pubErr) {
                console.warn('Sinkronisasi hasil_seleksi (Proses) dilewati:', pubErr.message);
            }

            app.syncLocalItem(docId, latestData);
            app.showToast('Data berhasil dikunci untuk Anda (status: Proses).', 'info');
            showEditModal(latestData);
        } catch (err) {
            console.error('Claim lock error:', err);
            app.showToast(err.message || 'Gagal mengambil kunci data.', 'error', 6000);
            await app.refreshData();
        }
    }

    async function openLockedEdit(docId) {
        const app = getApp();
        try {
            const snap = await app.db.collection('pendaftar').doc(docId).get();
            if (!snap.exists) { app.showToast('Data tidak ditemukan.', 'error'); return; }
            const data = { id: snap.id, ...snap.data() };
            const lockedBy = SPMB.normalizeEmail(data.lockedBy);
            if (lockedBy && lockedBy !== app.currentEmail() && !app.isAdmin()) {
                app.showToast(`Data sedang diproses oleh ${lockedBy}`, 'error');
                app.syncLocalItem(docId, data);
                return;
            }
            app.syncLocalItem(docId, data);
            showEditModal(data);
        } catch (err) {
            app.showToast('Gagal membuka data: ' + err.message, 'error');
        }
    }

    async function releaseLock(docId) {
        const app = getApp();
        const myEmail = app.currentEmail();
        const docRef = app.db.collection('pendaftar').doc(docId);

        try {
            let updatedDoc = null;
            await app.db.runTransaction(async (tx) => {
                const snap = await tx.get(docRef);
                if (!snap.exists) throw new Error('Data tidak ditemukan.');
                const data = snap.data();
                const existingLock = SPMB.normalizeEmail(data.lockedBy);

                if (existingLock && existingLock !== myEmail && !app.isAdmin()) {
                    throw new Error(`Anda tidak berhak melepas kunci milik ${existingLock}`);
                }

                const nextVerif = (data.verifikasi === 'Sudah' || Boolean(data.verifikator)) ? 'Sudah' : 'Belum';
                tx.update(docRef, {
                    lockedBy: null,
                    lockedAt: null,
                    verifikasi: nextVerif
                });
                updatedDoc = { id: snap.id, ...data, lockedBy: null, lockedAt: null, verifikasi: nextVerif };
            });

            try {
                const publicKey = String(updatedDoc.nisn || docId).trim();
                await app.db.collection('hasil_seleksi').doc(publicKey).set(SPMB.buildPublicSelectionDoc(updatedDoc), { merge: true });
            } catch (_) {}

            app.syncLocalItem(docId, updatedDoc);
            app.showToast('Kunci berhasil dilepas. Data dapat diambil oleh verifikator lain.', 'success');
        } catch (err) {
            console.error('Release lock error:', err);
            app.showToast(err.message || 'Gagal melepas kunci.', 'error');
        }
    }

    async function releaseLockFromModal() {
        const docId = document.getElementById('editDocId')?.value;
        if (!docId) return;
        await releaseLock(docId);
        closeEditModal();
    }

    // ============================================================
    // EDIT MODAL LOGIC (NATIVE <dialog>)
    // ============================================================
    function tambahEditSertifikat(data = null) {
        const container = document.getElementById('editSertifikatContainer');
        if (!container) return;
        if (container.children.length >= 10) {
            getApp().showToast('Maksimal 10 sertifikat prestasi.', 'warning');
            return;
        }
        editSertifikatCount++;
        const id = editSertifikatCount;

        const div = document.createElement('div');
        div.className = 'flex flex-col sm:flex-row gap-2 items-stretch sm:items-center bg-slate-50 p-2.5 rounded-xl border border-slate-200';
        div.id = `editSertifikatRow_${id}`;
        div.innerHTML = `
            <input type="text" id="editSertifikatNama_${id}" maxlength="120" placeholder="Nama Sertifikat" class="flex-1 px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm outline-none focus:ring-2 focus:ring-blue-500">
            <select id="editSertifikatTingkat_${id}" class="sm:w-44 px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm outline-none focus:ring-2 focus:ring-blue-500">
                <option value="">— Tingkat —</option>
                <option value="Kabupaten/Kota">Kabupaten/Kota</option>
                <option value="Provinsi">Provinsi</option>
                <option value="Nasional">Nasional</option>
                <option value="Internasional">Internasional</option>
            </select>
            <button type="button" onclick="hapusEditSertifikat(${id})" class="px-2.5 py-2 text-red-600 hover:bg-red-50 rounded-lg transition text-xs font-semibold" title="Hapus sertifikat" aria-label="Hapus sertifikat">🗑️</button>
        `;
        container.appendChild(div);

        if (data) {
            document.getElementById(`editSertifikatNama_${id}`).value = data.nama || '';
            document.getElementById(`editSertifikatTingkat_${id}`).value = data.tingkat || '';
        }
    }

    function hapusEditSertifikat(id) {
        document.getElementById(`editSertifikatRow_${id}`)?.remove();
    }

    function getEditSertifikatData() {
        const rows = document.getElementById('editSertifikatContainer')?.children || [];
        const data = [];
        for (let i = 0; i < rows.length; i++) {
            const rowId = rows[i].id.split('_')[1];
            const nama = document.getElementById(`editSertifikatNama_${rowId}`)?.value.trim() || '';
            const tingkat = document.getElementById(`editSertifikatTingkat_${rowId}`)?.value || '';
            if (nama && tingkat) data.push({ nama, tingkat });
        }
        return data;
    }

    function toggleKipInput() {
        const kipSelect = document.getElementById('editKip');
        const kipInput = document.getElementById('editKipNo');
        if (!kipSelect || !kipInput) return;
        if (kipSelect.value === 'Ada') {
            kipInput.classList.remove('hidden');
        } else {
            kipInput.classList.add('hidden');
            kipInput.value = '';
        }
    }

    function toggleEditKoordinat() {
        const inputCont = document.getElementById('editKoordinatInputContainer');
        if (!inputCont) return;
        if (inputCont.classList.contains('hidden')) {
            inputCont.classList.remove('hidden');
            document.getElementById('editKoordinatInput')?.focus();
        } else {
            inputCont.classList.add('hidden');
            document.getElementById('editKoordinatInput').value = '';
        }
    }

    function applyKoordinat() {
        const app = getApp();
        const val = document.getElementById('editKoordinatInput')?.value.trim() || '';
        if (!val) return;
        const parts = val.split(',');
        if (parts.length === 2) {
            const lat = parseFloat(parts[0]);
            const lng = parseFloat(parts[1]);
            if (!isNaN(lat) && !isNaN(lng)) {
                app.state.currentKoord = { lat, lng };
                const dist = SPMB.haversineDistance(lat, lng, SPMB_CONFIG.sekolahKoordinat.lat, SPMB_CONFIG.sekolahKoordinat.lng);
                const distRounded = Math.round(dist * 100) / 100;
                document.getElementById('editJarak').value = distRounded;

                const koordLink = document.getElementById('editKoordinatLink');
                koordLink.href = `https://www.google.com/maps?q=${lat},${lng}`;
                koordLink.textContent = `${lat}, ${lng}`;

                toggleEditKoordinat();
                app.showToast(`Koordinat diperbarui. Jarak disesuaikan menjadi ${distRounded} KM.`, 'success');
            } else {
                app.showToast('Format koordinat salah. Gunakan angka (contoh: 0.4263, 101.6466).', 'error');
            }
        } else {
            app.showToast('Pisahkan Latitude dan Longitude dengan tanda koma (,).', 'error');
        }
    }

    function showEditModal(data) {
        const app = getApp();
        const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };

        setVal('editDocId', data.id || '');
        setVal('editNisn', data.nisn || '');
        setVal('editJalur', data.jalurPendaftaran || 'Domisili');
        setVal('editNama', data.namaLengkap || '');
        setVal('editJK', data.jenisKelamin || 'Laki-laki');
        setVal('editAgama', data.agama || 'Islam');
        setVal('editHp', data.hpSiswa || '');
        setVal('editTempatLahir', data.tempatLahir || '');
        setVal('editTglLahir', data.tanggalLahir || '');
        setVal('editAlamat', data.alamat || '');
        setVal('editJarak', data.jarakRumah ?? 0);

        const lockInfo = document.getElementById('editLockInfo');
        if (lockInfo) {
            lockInfo.textContent = data.lockedBy
                ? `🔒 Sedang dikunci oleh: ${data.lockedBy}`
                : 'Status kunci: Terbuka';
        }
        document.getElementById('btnReleaseLockModal')?.classList.toggle('hidden', !data.lockedBy);

        const koordLink = document.getElementById('editKoordinatLink');
        document.getElementById('editKoordinatInputContainer')?.classList.add('hidden');
        setVal('editKoordinatInput', '');
        if (data.koordinatUser && data.koordinatUser.lat != null && data.koordinatUser.lng != null) {
            app.state.currentKoord = { lat: data.koordinatUser.lat, lng: data.koordinatUser.lng };
            koordLink.href = `https://www.google.com/maps?q=${app.state.currentKoord.lat},${app.state.currentKoord.lng}`;
            koordLink.textContent = `${app.state.currentKoord.lat}, ${app.state.currentKoord.lng}`;
        } else {
            app.state.currentKoord = { lat: null, lng: null };
            koordLink.href = '#';
            koordLink.textContent = 'Belum ada koordinat';
        }

        setVal('editTinggal', data.tinggalBersama || 'Orang Tua');
        setVal('editAyah', data.namaAyah || '');
        setVal('editStatusAyah', data.statusAyah || 'Masih Hidup');
        setVal('editKerjaAyah', data.pekerjaanAyah || '');
        setVal('editGajiAyah', data.penghasilanAyah ? Number(data.penghasilanAyah).toLocaleString('id-ID') : '');
        setVal('editHpAyah', data.hpAyah || '');

        setVal('editIbu', data.namaIbu || '');
        setVal('editStatusIbu', data.statusIbu || 'Masih Hidup');
        setVal('editKerjaIbu', data.pekerjaanIbu || '');
        setVal('editGajiIbu', data.penghasilanIbu ? Number(data.penghasilanIbu).toLocaleString('id-ID') : '');
        setVal('editHpIbu', data.hpIbu || '');

        setVal('editWali', data.namaWali || '');
        setVal('editHpWali', data.hpWali || '');

        const certContainer = document.getElementById('editSertifikatContainer');
        if (certContainer) certContainer.innerHTML = '';
        if (Array.isArray(data.sertifikat)) data.sertifikat.forEach(s => tambahEditSertifikat(s));

        setVal('editSekolah', data.asalSekolah || '');
        setVal('editSkl', data.rataIjazah || '');
        setVal('editMat', data.tkaMatematika || '');
        setVal('editIndo', data.tkaBahasaIndonesia || '');
        setVal('editRapor41', data.rapor41 || '');
        setVal('editRapor42', data.rapor42 || '');
        setVal('editRapor51', data.rapor51 || '');
        setVal('editRapor52', data.rapor52 || '');
        setVal('editRapor61', data.rapor61 || '');

        const docs = data.dokumen || {};
        setVal('editKip', docs.kip || 'Tidak');
        setVal('editKipNo', docs.kipNo || '');
        toggleKipInput();
        setVal('editIjzTk', docs.ijazahTk || 'Tidak');
        setVal('editIjzMda', docs.ijazahMda || 'Tidak');
        setVal('editAkte', docs.akte || 'Tidak');
        setVal('editKk', docs.kk || 'Tidak');
        setVal('editSktm', docs.sktm || 'Tidak');
        setVal('editDomisili', docs.domisili || 'Tidak');
        setVal('editPrestasi', docs.prestasi || 'Tidak');

        setVal('editVerifikasi', data.verifikasi || 'Proses');
        setVal('editMembaca', data.membaca || '-');
        setVal('editVerifikator', data.verifikator || '-');

        const headerName = document.getElementById('editHeaderStudentName');
        const headerMeta = document.getElementById('editHeaderStudentMeta');
        if (headerName) headerName.textContent = data.namaLengkap || 'Peserta Didik';
        if (headerMeta) headerMeta.textContent = `NISN ${data.nisn || '-'} · Jalur ${data.jalurPendaftaran || '-'}`;

        app.showSection('edit-siswa');
    }

    function closeEditModal() {
        getApp().showSection('seleksi');
    }

    async function saveEdit(e) {
        e.preventDefault();
        const app = getApp();
        const scoreIds = ['editSkl', 'editMat', 'editIndo', 'editRapor41', 'editRapor42', 'editRapor51', 'editRapor52', 'editRapor61'];
        for (const id of scoreIds) {
            if (!SPMB.isValidScoreOptional(document.getElementById(id).value)) {
                app.showToast('Semua nilai SKL, TKA, dan Rapor harus berada di rentang 0–100.', 'error');
                document.getElementById(id).focus();
                return;
            }
        }

        const btn = document.getElementById('btnSaveEdit');
        btn.disabled = true;
        btn.textContent = 'Menyimpan...';

        const docId = document.getElementById('editDocId').value;
        const existing = app.state.allPendaftar.find(d => d.id === docId) || {};

        const mat = parseFloat(document.getElementById('editMat').value) || 0;
        const indo = parseFloat(document.getElementById('editIndo').value) || 0;
        const tkaTotal = Math.round((mat + indo) * 100) / 100;

        const rVals = ['editRapor41', 'editRapor42', 'editRapor51', 'editRapor52', 'editRapor61'].map(id => parseFloat(document.getElementById(id).value) || 0);
        const filledR = rVals.filter(v => v > 0);
        const rataRapor = filledR.length > 0 ? Math.round((filledR.reduce((a, b) => a + b, 0) / filledR.length) * 100) / 100 : 0;

        const koordContainer = document.getElementById('editKoordinatInputContainer');
        const koordInput = document.getElementById('editKoordinatInput').value.trim();
        if (koordContainer && !koordContainer.classList.contains('hidden') && koordInput) {
            const parts = koordInput.split(',');
            if (parts.length === 2) {
                const lat = parseFloat(parts[0]);
                const lng = parseFloat(parts[1]);
                if (!isNaN(lat) && !isNaN(lng)) {
                    app.state.currentKoord = { lat, lng };
                    const dist = SPMB.haversineDistance(lat, lng, SPMB_CONFIG.sekolahKoordinat.lat, SPMB_CONFIG.sekolahKoordinat.lng);
                    document.getElementById('editJarak').value = Math.round(dist * 100) / 100;
                }
            }
        }

        const jarak = parseFloat(document.getElementById('editJarak').value) || 0;
        const tglLahir = document.getElementById('editTglLahir').value;
        const skorJarak = SPMB.calculateDistanceScore(jarak);
        const skorUsia = SPMB.calculateAgeScore(tglLahir);
        const skorTotal = Math.round((skorJarak + skorUsia) * 100) / 100;

        const sertifikatList = getEditSertifikatData();
        const poinSertifikat = SPMB.calculateCertificatePoints(sertifikatList);
        const jalurVal = document.getElementById('editJalur').value;
        const namaVal = document.getElementById('editNama').value.trim();
        const skorAkhirVal = SPMB.calculateFinalScore(jalurVal, skorTotal, rataRapor, poinSertifikat);

        const verifStatus = document.getElementById('editVerifikasi').value;
        const myEmail = app.currentEmail();

        const nextLockedBy = verifStatus === 'Proses' ? myEmail : null;
        const nextLockedAt = verifStatus === 'Proses' ? (existing.lockedAt || new Date().toISOString()) : null;
        const nextVerifikator = verifStatus === 'Sudah' ? myEmail : (existing.verifikator || null);

        const updatedData = {
            nisn: existing.nisn || docId,
            status: existing.status || 'terdaftar',
            jalurPendaftaran: jalurVal,
            namaLengkap: namaVal,
            namaLengkap_lower: namaVal.toLowerCase(),
            jenisKelamin: document.getElementById('editJK').value,
            agama: document.getElementById('editAgama').value,
            hpSiswa: document.getElementById('editHp').value.trim() || null,
            tempatLahir: document.getElementById('editTempatLahir').value.trim(),
            tanggalLahir: tglLahir,
            alamat: document.getElementById('editAlamat').value.trim(),
            jarakRumah: jarak,
            tinggalBersama: document.getElementById('editTinggal').value,

            namaAyah: document.getElementById('editAyah').value.trim(),
            statusAyah: document.getElementById('editStatusAyah').value,
            pekerjaanAyah: document.getElementById('editKerjaAyah').value.trim() || null,
            penghasilanAyah: SPMB.parseCurrencyValue(document.getElementById('editGajiAyah').value),
            hpAyah: document.getElementById('editHpAyah').value.trim() || null,

            namaIbu: document.getElementById('editIbu').value.trim(),
            statusIbu: document.getElementById('editStatusIbu').value,
            pekerjaanIbu: document.getElementById('editKerjaIbu').value.trim() || null,
            penghasilanIbu: SPMB.parseCurrencyValue(document.getElementById('editGajiIbu').value),
            hpIbu: document.getElementById('editHpIbu').value.trim() || null,

            namaWali: document.getElementById('editWali').value.trim() || null,
            hpWali: document.getElementById('editHpWali').value.trim() || null,

            asalSekolah: document.getElementById('editSekolah').value.trim(),
            sertifikat: sertifikatList,
            poinSertifikat: poinSertifikat,
            rataIjazah: parseFloat(document.getElementById('editSkl').value) || 0,
            rapor41: rVals[0],
            rapor42: rVals[1],
            rapor51: rVals[2],
            rapor52: rVals[3],
            rapor61: rVals[4],
            rataRapor: rataRapor,
            tkaMatematika: mat,
            tkaBahasaIndonesia: indo,
            tkaTotal: tkaTotal,

            koordinatUser: app.state.currentKoord.lat != null && app.state.currentKoord.lng != null ? app.state.currentKoord : null,
            skor: { jarak: skorJarak, usia: skorUsia, total: skorTotal },
            skorAkhir: skorAkhirVal,

            dokumen: {
                kip: document.getElementById('editKip').value,
                kipNo: document.getElementById('editKipNo').value.trim(),
                ijazahTk: document.getElementById('editIjzTk').value,
                ijazahMda: document.getElementById('editIjzMda').value,
                akte: document.getElementById('editAkte').value,
                kk: document.getElementById('editKk').value,
                sktm: document.getElementById('editSktm').value,
                domisili: document.getElementById('editDomisili').value,
                prestasi: document.getElementById('editPrestasi').value
            },

            verifikasi: verifStatus,
            membaca: document.getElementById('editMembaca').value,
            verifikator: nextVerifikator,
            lockedBy: nextLockedBy,
            lockedAt: nextLockedAt,
            updatedAt: new Date().toISOString()
        };

        const cleanUpdate = SPMB.sanitizeFirestoreData(updatedData);
        const publicDoc = SPMB.buildPublicSelectionDoc(cleanUpdate);
        const publicKey = String(cleanUpdate.nisn || docId).trim();

        try {
            const batch = app.db.batch();
            batch.set(app.db.collection('pendaftar').doc(docId), cleanUpdate, { merge: true });
            batch.set(app.db.collection('hasil_seleksi').doc(publicKey), publicDoc, { merge: true });
            await batch.commit();

            app.syncLocalItem(docId, { id: docId, ...cleanUpdate });
            closeEditModal();
            app.showToast('Perubahan & skor berhasil disimpan!', 'success');
        } catch (error) {
            console.error('Save Edit Error:', error);
            app.showToast('Gagal menyimpan: ' + error.message, 'error');
        } finally {
            btn.disabled = false;
            btn.textContent = 'Simpan Perubahan';
        }
    }

    // ============================================================
    // DETAIL MODAL (XSS-SAFE NATIVE <dialog>)
    // ============================================================
    function detailRowRaw(label, safeHtmlValue) {
        return `
            <div class="bg-slate-50 border border-slate-100 rounded-xl p-3">
                <div class="text-[11px] text-slate-500 font-semibold uppercase tracking-wide mb-0.5">${SPMB.escapeHtml(label)}</div>
                <div class="text-sm font-semibold text-slate-800 break-words">${safeHtmlValue || '-'}</div>
            </div>`;
    }

    function detailRow(label, value) {
        return detailRowRaw(label, SPMB.escapeHtml(value ?? '-'));
    }

    function showDetailById(docId) {
        const app = getApp();
        const data = app.state.allPendaftar.find(d => d.id === docId);
        if (!data) { app.showToast('Data tidak ditemukan.', 'error'); return; }

        const content = document.getElementById('detailContent');
        const skorDom = SPMB.calculateFinalScore('Domisili', (data.skor?.jarak || 0) + (data.skor?.usia || 0), 0, 0).toFixed(2);
        const skorPres = SPMB.calculateFinalScore('Prestasi', 0, data.rataRapor, data.poinSertifikat).toFixed(2);
        const certDetailStr = Array.isArray(data.sertifikat) && data.sertifikat.length > 0
            ? data.sertifikat.map(s => `${SPMB.escapeHtml(s.nama)} (${SPMB.escapeHtml(s.tingkat)})`).join('<br>')
            : '-';

        content.innerHTML = `
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div class="md:col-span-2 bg-blue-50/70 rounded-xl p-4 border border-blue-100">
                    <div class="text-xs text-blue-700 font-semibold uppercase tracking-wider mb-1">Data Siswa</div>
                    <div class="text-lg font-bold text-slate-900">${SPMB.escapeHtml(data.namaLengkap || '-')}</div>
                    <div class="text-sm text-slate-600 mt-0.5 font-mono">NISN: ${SPMB.escapeHtml(data.nisn || '-')} · Jalur: ${SPMB.escapeHtml(data.jalurPendaftaran || '-')}</div>
                </div>
                ${detailRow('Jenis Kelamin', data.jenisKelamin)}
                ${detailRow('Agama', data.agama)}
                ${detailRow('Tempat Lahir', data.tempatLahir)}
                ${detailRow('Tanggal Lahir', data.tanggalLahir)}
                ${detailRow('Alamat', data.alamat)}
                ${detailRow('Tinggal Bersama', data.tinggalBersama)}
                ${detailRow('Jarak Rumah', data.jarakRumah != null ? data.jarakRumah + ' KM' : '-')}
                ${detailRow('HP Siswa', data.hpSiswa)}
            </div>
            <hr class="my-4 border-slate-200/80">
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div class="md:col-span-2 text-xs text-amber-800 bg-amber-50 border border-amber-100 px-3.5 py-2 rounded-xl font-bold uppercase tracking-wider">Data Orang Tua &amp; Wali</div>
                ${detailRow('Nama Ayah', data.namaAyah)}
                ${detailRow('Status Ayah', data.statusAyah)}
                ${detailRow('Pekerjaan Ayah', data.pekerjaanAyah)}
                ${detailRow('Penghasilan Ayah', data.penghasilanAyah ? 'Rp ' + Number(data.penghasilanAyah).toLocaleString('id-ID') : '-')}
                ${detailRow('HP Ayah', data.hpAyah)}
                ${detailRow('Nama Ibu', data.namaIbu)}
                ${detailRow('Status Ibu', data.statusIbu)}
                ${detailRow('Pekerjaan Ibu', data.pekerjaanIbu)}
                ${detailRow('Penghasilan Ibu', data.penghasilanIbu ? 'Rp ' + Number(data.penghasilanIbu).toLocaleString('id-ID') : '-')}
                ${detailRow('HP Ibu', data.hpIbu)}
                ${detailRow('Nama Wali', data.namaWali)}
                ${detailRow('HP Wali', data.hpWali)}
            </div>
            <hr class="my-4 border-slate-200/80">
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div class="md:col-span-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-100 px-3.5 py-2 rounded-xl font-bold uppercase tracking-wider">Nilai Akademik &amp; Skor</div>
                ${detailRow('Asal Sekolah', data.asalSekolah)}
                ${detailRow('Nilai SKL/Ijazah', data.rataIjazah)}
                ${detailRow('Rapor (4.1 - 6.1)', [data.rapor41, data.rapor42, data.rapor51, data.rapor52, data.rapor61].map(v => v || '-').join(' / '))}
                ${detailRow('Rata-rata Rapor', data.rataRapor)}
                ${detailRowRaw('Sertifikat Prestasi', certDetailStr)}
                ${detailRow('Poin Sertifikat', data.poinSertifikat || 0)}
                ${detailRow('TKA (Mat / B.Ind / Total)', `${data.tkaMatematika || 0} / ${data.tkaBahasaIndonesia || 0} / ${data.tkaTotal || 0}`)}
                ${detailRow('Skor Domisili (Jarak + Usia)', `${skorDom} (${Number(data.skor?.jarak || 0).toFixed(2)} + ${data.skor?.usia || 0})`)}
                ${detailRow('Skor Prestasi', skorPres)}
                ${detailRow('Verifikasi', data.verifikasi || 'Belum')}
                ${detailRow('Dikunci Oleh', data.lockedBy || '-')}
                ${detailRow('Status Kelulusan', data.status || 'terdaftar')}
                ${detailRow('Tanggal Daftar', SPMB.formatDateIndo(data.tanggalDaftar))}
            </div>
            <hr class="my-4 border-slate-200/80">
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div class="md:col-span-2 text-xs text-indigo-800 bg-indigo-50 border border-indigo-100 px-3.5 py-2 rounded-xl font-bold uppercase tracking-wider">Berkas &amp; Verifikator</div>
                ${detailRow('KIP / PIP', data.dokumen?.kip === 'Ada' ? 'Ada (' + (data.dokumen?.kipNo || '-') + ')' : (data.dokumen?.kip || '-'))}
                ${detailRow('Ijazah TK', data.dokumen?.ijazahTk || '-')}
                ${detailRow('Ijazah MDA', data.dokumen?.ijazahMda || '-')}
                ${detailRow('Akte Kelahiran', data.dokumen?.akte || '-')}
                ${detailRow('Kartu Keluarga', data.dokumen?.kk || '-')}
                ${detailRow('SKTM', data.dokumen?.sktm || '-')}
                ${detailRow('Surat Domisili', data.dokumen?.domisili || '-')}
                ${detailRow('Berkas Sertifikat', data.dokumen?.prestasi || '-')}
                ${detailRow('Kemampuan Membaca', data.membaca || '-')}
                ${detailRow('Verifikator', data.verifikator || '-')}
            </div>
        `;

        app.openDialog('detailModal');
    }

    function closeDetailModal() {
        getApp().closeDialog('detailModal');
    }

    // Export global handlers
    global.sortSeleksi = sortSeleksi;
    global.loadSeleksiData = loadSeleksiData;
    global.renderSeleksiTableBody = renderSeleksiTableBody;
    global.claimAndEdit = claimAndEdit;
    global.openLockedEdit = openLockedEdit;
    global.releaseLock = releaseLock;
    global.releaseLockFromModal = releaseLockFromModal;
    global.tambahEditSertifikat = tambahEditSertifikat;
    global.hapusEditSertifikat = hapusEditSertifikat;
    global.toggleKipInput = toggleKipInput;
    global.toggleEditKoordinat = toggleEditKoordinat;
    global.applyKoordinat = applyKoordinat;
    global.showEditModal = showEditModal;
    global.closeEditModal = closeEditModal;
    global.saveEdit = saveEdit;
    global.showDetailById = showDetailById;
    global.closeDetailModal = closeDetailModal;
})(window);
