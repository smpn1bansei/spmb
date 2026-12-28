// ============================================================
// MODUL PUSAT CETAK & EXPORT NATIVE (0 FIRESTORE READ TAMBAHAN)
// Menggunakan langsung cache memori AdminApp.state.allPendaftar.
// Mendukung Cetak Rekap A4, Cetak Individu A4, Export Excel, & Backup JSON.
// ============================================================

(function (global) {
    'use strict';

    let activeCetakTab = 'rekap';
    let individuFiltered = [];
    let individuPage = 1;
    const ITEMS_PER_PAGE = 10;

    function getApp() {
        return global.AdminApp;
    }

    function formatKoordinatText(koord) {
        if (koord && typeof koord === 'object' && koord.lat != null && koord.lng != null) {
            return `${Number(koord.lat).toFixed(6)}, ${Number(koord.lng).toFixed(6)}`;
        }
        if (typeof koord === 'string' && koord.trim()) return koord.trim();
        return '-';
    }

    function setPrintDateLabels() {
        const dateStr = new Date().toLocaleDateString('id-ID', {
            timeZone: 'Asia/Jakarta',
            day: 'numeric',
            month: 'long',
            year: 'numeric'
        });
        document.querySelectorAll('.js-cetak-date').forEach(el => { el.textContent = dateStr; });
    }

    function initCetakView() {
        setPrintDateLabels();
        const app = getApp();
        const badge = document.getElementById('cetakCacheInfo');
        if (badge && app) {
            badge.textContent = `${app.state.allPendaftar.length} data di cache lokal (0 read)`;
        }
        switchCetakTab(activeCetakTab);
    }

    function switchCetakTab(tab) {
        activeCetakTab = tab === 'individu' ? 'individu' : 'rekap';

        const btnRekap = document.getElementById('cetakTabBtnRekap');
        const btnInd = document.getElementById('cetakTabBtnIndividu');
        const paneRekap = document.getElementById('cetakPaneRekap');
        const paneInd = document.getElementById('cetakPaneIndividu');

        const activeCls = 'px-4 py-2 rounded-xl text-sm font-semibold bg-blue-900 text-white shadow-xs transition';
        const idleCls = 'px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100 transition';

        if (btnRekap) btnRekap.className = activeCetakTab === 'rekap' ? activeCls : idleCls;
        if (btnInd) btnInd.className = activeCetakTab === 'individu' ? activeCls : idleCls;

        paneRekap?.classList.toggle('hidden', activeCetakTab !== 'rekap');
        paneInd?.classList.toggle('hidden', activeCetakTab !== 'individu');

        if (activeCetakTab === 'rekap') {
            loadCetakRekap();
        } else {
            filterCetakIndividu();
        }
    }

    // ============================================================
    // 1. CETAK REKAP (0 READ — DARI CACHE MEMORI)
    // ============================================================
    function loadCetakRekap() {
        const app = getApp();
        if (!app) return;

        const jalur = document.getElementById('cetakFilterJalur')?.value || '';
        const statusFilter = document.getElementById('cetakFilterStatus')?.value || '';
        const tbody = document.getElementById('cetakRekapBody');
        const theadRow = document.getElementById('cetakRekapHeaderRow');
        if (!tbody || !theadRow) return;

        let results = [...app.state.allPendaftar];
        if (jalur) results = results.filter(d => d.jalurPendaftaran === jalur);
        if (statusFilter) {
            const target = statusFilter.toLowerCase();
            results = results.filter(d => {
                const st = (d.status || 'terdaftar').toLowerCase();
                if (target === 'diterima') return st === 'diterima' || st === 'lulus';
                if (target === 'ditolak') return st === 'ditolak' || st === 'tidak lulus';
                return st === 'terdaftar';
            });
        }

        results = SPMB.sortApplicantsByJalur(results, jalur);

        let showSkor1 = true;
        let labelSkor1 = 'Skor Domisili';
        let showSkor2 = true;
        const labelSkor2 = 'Skor Prestasi';
        if (jalur === 'Domisili' || jalur === 'Afirmasi' || jalur === 'Mutasi') {
            showSkor2 = false;
            labelSkor1 = 'Skor ' + jalur;
        } else if (jalur === 'Prestasi') {
            showSkor1 = false;
        }
        const colCount = 7 + (showSkor1 ? 1 : 0) + (showSkor2 ? 1 : 0);

        let headerHTML = `
            <th scope="col" class="border border-slate-300 px-3 py-2 text-center w-10">No</th>
            <th scope="col" class="border border-slate-300 px-3 py-2 text-left">NISN</th>
            <th scope="col" class="border border-slate-300 px-3 py-2 text-left">Nama Lengkap</th>
            <th scope="col" class="border border-slate-300 px-3 py-2 text-left">Asal Sekolah</th>
            <th scope="col" class="border border-slate-300 px-3 py-2 text-center">L/P</th>
        `;
        if (showSkor1) headerHTML += `<th scope="col" class="border border-slate-300 px-3 py-2 text-center">${SPMB.escapeHtml(labelSkor1)}</th>`;
        if (showSkor2) headerHTML += `<th scope="col" class="border border-slate-300 px-3 py-2 text-center">${SPMB.escapeHtml(labelSkor2)}</th>`;
        headerHTML += `<th scope="col" class="border border-slate-300 px-3 py-2 text-center">Status</th>`;
        headerHTML += `<th scope="col" class="border border-slate-300 px-3 py-2 text-center w-20">Verifikasi</th>`;
        theadRow.innerHTML = headerHTML;

        const jalurLabel = jalur ? jalur.toUpperCase() : 'SEMUA JALUR';
        const statusLabel = statusFilter ? statusFilter.toUpperCase() : 'SEMUA STATUS';
        const titleEl = document.getElementById('cetakRekapTitle');
        const subEl = document.getElementById('cetakRekapSubtitle');
        if (titleEl) titleEl.textContent = `REKAPITULASI PENDAFTAR SPMB — ${jalurLabel}`;
        if (subEl) subEl.textContent = `Jalur: ${jalurLabel} | Status: ${statusLabel} | Total: ${results.length} siswa`;

        if (results.length === 0) {
            tbody.innerHTML = `<tr><td colspan="${colCount}" class="border border-slate-300 px-3 py-8 text-center text-slate-400">Tidak ada data pendaftar untuk filter ini.</td></tr>`;
            return;
        }

        const statusStyle = (s) => {
            const low = (s || 'terdaftar').toLowerCase();
            if (low === 'diterima' || low === 'lulus') return 'color:#15803d;font-weight:600';
            if (low === 'ditolak' || low === 'tidak lulus') return 'color:#dc2626;font-weight:600';
            return 'color:#1d4ed8;font-weight:600';
        };

        tbody.innerHTML = results.map((item, idx) => {
            const st = item.status || 'Terdaftar';
            const verif = item.verifikasi === 'Sudah'
                ? '<span class="text-emerald-700 font-bold text-xs">Sudah</span>'
                : (item.verifikasi === 'Proses' ? '<span class="text-blue-600 font-bold text-xs">Proses</span>' : '<span class="text-red-600 font-bold text-xs">Belum</span>');
            const domVal = SPMB.calculateFinalScore('Domisili', (item.skor?.jarak || 0) + (item.skor?.usia || 0), 0, 0).toFixed(2);
            const presVal = SPMB.calculateFinalScore('Prestasi', 0, item.rataRapor, item.poinSertifikat).toFixed(2);

            let row = `
                <tr class="${idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}">
                    <td class="border border-slate-300 px-3 py-1.5 text-center text-slate-600 tabular-nums">${idx + 1}</td>
                    <td class="border border-slate-300 px-3 py-1.5 font-mono text-xs">${SPMB.escapeHtml(item.nisn || '-')}</td>
                    <td class="border border-slate-300 px-3 py-1.5 font-semibold text-slate-800">${SPMB.escapeHtml(item.namaLengkap || '-')}</td>
                    <td class="border border-slate-300 px-3 py-1.5 text-slate-700">${SPMB.escapeHtml(item.asalSekolah || '-')}</td>
                    <td class="border border-slate-300 px-3 py-1.5 text-center">${item.jenisKelamin === 'Laki-laki' ? 'L' : 'P'}</td>`;
            if (showSkor1) row += `<td class="border border-slate-300 px-3 py-1.5 text-center font-bold tabular-nums">${SPMB.escapeHtml(domVal)}</td>`;
            if (showSkor2) row += `<td class="border border-slate-300 px-3 py-1.5 text-center font-bold tabular-nums">${SPMB.escapeHtml(presVal)}</td>`;
            row += `<td class="border border-slate-300 px-3 py-1.5 text-center"><span style="${statusStyle(st)}">${SPMB.escapeHtml(st)}</span></td>
                    <td class="border border-slate-300 px-3 py-1.5 text-center">${verif}</td>
                </tr>`;
            return row;
        }).join('');
    }

    function printCetakArea(mode) {
        setPrintDateLabels();
        document.body.classList.remove('printing-rekap', 'printing-individu');
        document.body.classList.add(mode === 'individu' ? 'printing-individu' : 'printing-rekap');
        setTimeout(() => {
            window.print();
        }, 80);
    }

    global.addEventListener('afterprint', () => {
        document.body.classList.remove('printing-rekap', 'printing-individu');
    });

    // ============================================================
    // 2. CETAK INDIVIDU (0 READ — DARI CACHE MEMORI)
    // ============================================================
    function filterCetakIndividu() {
        const app = getApp();
        if (!app) return;
        const q = (document.getElementById('cetakSearchIndividu')?.value || '').toLowerCase();
        const sorted = [...app.state.allPendaftar].sort((a, b) => (a.namaLengkap || '').localeCompare(b.namaLengkap || '', 'id'));
        individuFiltered = sorted.filter(item =>
            !q ||
            (item.namaLengkap && item.namaLengkap.toLowerCase().includes(q)) ||
            (item.nisn && item.nisn.toLowerCase().includes(q)) ||
            (item.asalSekolah && item.asalSekolah.toLowerCase().includes(q))
        );
        individuPage = 1;
        renderCetakIndividuPage();
    }

    function renderCetakIndividuPage() {
        const tbody = document.getElementById('cetakIndividuBody');
        const pagEl = document.getElementById('cetakIndividuPagination');
        if (!tbody) return;

        const totalPages = Math.max(1, Math.ceil(individuFiltered.length / ITEMS_PER_PAGE));
        individuPage = Math.min(individuPage, totalPages);

        if (individuFiltered.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" class="px-6 py-10 text-center text-slate-400">Tidak ada data siswa ditemukan.</td></tr>';
            if (pagEl) pagEl.innerHTML = '';
            return;
        }

        const start = (individuPage - 1) * ITEMS_PER_PAGE;
        const slice = individuFiltered.slice(start, start + ITEMS_PER_PAGE);

        tbody.innerHTML = slice.map((item, idx) => {
            const st = item.status || 'Terdaftar';
            const safeId = SPMB.escapeHtml(item.id);
            return `
                <tr class="table-row transition">
                    <td class="px-3.5 py-2.5 text-center text-slate-500 text-xs tabular-nums">${start + idx + 1}</td>
                    <td class="px-3.5 py-2.5 font-mono text-xs text-slate-700">${SPMB.escapeHtml(item.nisn || '-')}</td>
                    <td class="px-3.5 py-2.5 font-semibold text-slate-800">${SPMB.escapeHtml(item.namaLengkap || '-')}</td>
                    <td class="px-3.5 py-2.5 text-slate-600 hidden sm:table-cell">${SPMB.escapeHtml(item.asalSekolah || '-')}</td>
                    <td class="px-3.5 py-2.5 text-center hidden sm:table-cell"><span class="px-2 py-0.5 bg-slate-100 text-slate-700 text-xs font-medium rounded-md">${SPMB.escapeHtml(item.jalurPendaftaran || '-')}</span></td>
                    <td class="px-3.5 py-2.5 text-center hidden sm:table-cell">${getApp().renderStatusBadge(st)}</td>
                    <td class="px-3.5 py-2.5 text-center">
                        <div class="flex items-center justify-center gap-1.5">
                            <button type="button" onclick="previewCetakIndividu('${safeId}', false)" class="px-2.5 py-1.5 bg-slate-100 text-slate-700 hover:bg-slate-200 rounded-lg text-xs font-semibold transition">👁 Preview</button>
                            <button type="button" onclick="previewCetakIndividu('${safeId}', true)" class="px-2.5 py-1.5 bg-blue-50 text-blue-800 border border-blue-200 hover:bg-blue-100 rounded-lg text-xs font-semibold transition">🖨️ Cetak</button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

        if (pagEl) {
            const total = individuFiltered.length;
            const end = Math.min(individuPage * ITEMS_PER_PAGE, total);
            pagEl.innerHTML = `
                <div class="flex items-center justify-between flex-wrap gap-2 text-xs text-slate-500">
                    <span>Menampilkan <strong>${start + 1}–${end}</strong> dari <strong>${total}</strong> siswa</span>
                    <div class="flex items-center gap-1.5">
                        <button type="button" onclick="goCetakIndividuPage(${individuPage - 1})" ${individuPage <= 1 ? 'disabled' : ''} class="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold disabled:opacity-40">‹ Sebelumnya</button>
                        <span class="px-2 font-semibold text-slate-700">Hal ${individuPage}/${totalPages}</span>
                        <button type="button" onclick="goCetakIndividuPage(${individuPage + 1})" ${individuPage >= totalPages ? 'disabled' : ''} class="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold disabled:opacity-40">Berikutnya ›</button>
                    </div>
                </div>
            `;
        }
    }

    function goCetakIndividuPage(page) {
        const totalPages = Math.max(1, Math.ceil(individuFiltered.length / ITEMS_PER_PAGE));
        if (page < 1 || page > totalPages) return;
        individuPage = page;
        renderCetakIndividuPage();
    }

    function previewCetakIndividu(docId, autoPrint = true) {
        const app = getApp();
        const data = app?.state.allPendaftar.find(i => i.id === docId);
        if (!data) {
            app?.showToast('Data siswa tidak ditemukan di cache.', 'error');
            return;
        }

        const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
        const dok = data.dokumen || {};

        setTxt('cInd_nisn', data.nisn || '-');
        setTxt('cInd_nama', data.namaLengkap || '-');
        setTxt('cInd_jk', data.jenisKelamin || '-');
        setTxt('cInd_ttl', `${data.tempatLahir || '-'}, ${data.tanggalLahir || '-'}`);
        setTxt('cInd_agama', data.agama || '-');
        setTxt('cInd_tinggal', data.tinggalBersama || data.tinggalbersama || '-');
        setTxt('cInd_alamat', data.alamat || '-');
        setTxt('cInd_gps', formatKoordinatText(data.koordinatUser));
        setTxt('cInd_sekolah', data.asalSekolah || '-');
        setTxt('cInd_hp_siswa', data.hpSiswa || '-');

        setTxt('cInd_ayah', `${data.namaAyah || '-'} (${data.statusAyah || '-'}) · ${data.pekerjaanAyah || '-'} · ${data.penghasilanAyah ? 'Rp ' + Number(data.penghasilanAyah).toLocaleString('id-ID') : '-'} · HP: ${data.hpAyah || '-'}`);
        setTxt('cInd_ibu', `${data.namaIbu || '-'} (${data.statusIbu || '-'}) · ${data.pekerjaanIbu || '-'} · ${data.penghasilanIbu ? 'Rp ' + Number(data.penghasilanIbu).toLocaleString('id-ID') : '-'} · HP: ${data.hpIbu || '-'}`);
        setTxt('cInd_wali', data.namaWali ? `${data.namaWali} · HP: ${data.hpWali || '-'}` : '-');

        const jalurText = data.jalurPendaftaran || '-';
        setTxt('cInd_jalur', jalurText);
        setTxt('cInd_status', data.status || 'Terdaftar');
        setTxt('cInd_verifikasi', data.verifikasi === 'Sudah' ? '✔ SUDAH DIVERIFIKASI' : (data.verifikasi === 'Proses' ? '⏳ SEDANG DIPROSES' : '✖ BELUM DIVERIFIKASI'));
        setTxt('cInd_verifikator', data.verifikator || '-');

        setTxt('cInd_rapor', `${data.rapor41 || '-'} / ${data.rapor42 || '-'} / ${data.rapor51 || '-'} / ${data.rapor52 || '-'} / ${data.rapor61 || '-'} (Rata²: ${data.rataRapor || '-'})`);
        setTxt('cInd_skl_tka', `SKL: ${data.rataIjazah || '-'} · TKA Mat: ${data.tkaMatematika || '-'} · TKA B.Ind: ${data.tkaBahasaIndonesia || '-'}`);

        const skorTot = SPMB.calculateFinalScore('Domisili', (data.skor?.jarak || 0) + (data.skor?.usia || 0), 0, 0).toFixed(2);
        const skorPres = SPMB.calculateFinalScore('Prestasi', 0, data.rataRapor, data.poinSertifikat).toFixed(2);
        setTxt('cInd_skor_akhir', data.jalurPendaftaran === 'Prestasi' ? skorPres : skorTot);
        setTxt('cInd_skor_rinci', `Jarak: ${data.jarakRumah ?? '-'} km (Skor ${data.skor?.jarak != null ? Number(data.skor.jarak).toFixed(2) : '-'}) · Usia: ${data.skor?.usia ?? '-'} · Poin Sertifikat: ${data.poinSertifikat || 0}`);

        setTxt('cInd_berkas', `KIP: ${dok.kip === 'Ada' ? 'Ada (' + (dok.kipNo || '-') + ')' : (dok.kip || 'Tidak')} · TK: ${dok.ijazahTk || dok.ijazah_tk || 'Tidak'} · MDA: ${dok.ijazahMda || dok.ijazah_mda || 'Tidak'} · Akte: ${dok.akte || 'Tidak'} · KK: ${dok.kk || 'Tidak'} · Domisili: ${dok.domisili || 'Tidak'} · SKTM: ${dok.sktm || 'Tidak'} · Prestasi: ${dok.prestasi || dok.sertifikat || 'Tidak'} · Baca: ${data.membaca || dok.membaca || 'Belum Diuji'}`);

        const sertEl = document.getElementById('cInd_sertifikat');
        if (sertEl) {
            if (Array.isArray(data.sertifikat) && data.sertifikat.length > 0) {
                sertEl.innerHTML = data.sertifikat.map((s, i) =>
                    `<span class="inline-block mr-3">${i + 1}. <strong>${SPMB.escapeHtml(s.nama || '-')}</strong> (${SPMB.escapeHtml(s.tingkat || '-')})</span>`
                ).join('');
            } else {
                sertEl.innerHTML = '<span class="text-slate-400 italic">Tidak ada sertifikat</span>';
            }
        }

        const namaOrtu = [data.namaAyah, data.namaIbu, data.namaWali].find(n => n && n !== '-');
        setTxt('cInd_ttd_ortu', namaOrtu || '(........................................)');

        const area = document.getElementById('cetakAreaIndividuWrap');
        area?.classList.remove('hidden');
        area?.scrollIntoView({ behavior: 'smooth', block: 'start' });

        if (autoPrint) {
            printCetakArea('individu');
        }
    }

    // ============================================================
    // 3. EXPORT EXCEL (.XLSX) & BACKUP JSON (0 READ — DARI CACHE)
    // ============================================================
    async function exportExcelFromCache() {
        const app = getApp();
        const list = app?.state.allPendaftar || [];
        if (!list.length) {
            app?.showToast('Tidak ada data pendaftar untuk diekspor.', 'warning');
            return;
        }
        if (typeof global.XLSX === 'undefined') {
            app?.showToast('Pustaka SheetJS (Excel) belum selesai dimuat. Coba beberapa detik lagi.', 'error');
            return;
        }

        const ok = await app.confirmAction({
            title: 'Export Data ke Excel (.xlsx)',
            message: `Unduh ${list.length} data pendaftar dari cache lokal ke file Excel (0 read Firestore)?`,
            confirmLabel: 'Ya, Unduh Excel',
            cancelLabel: 'Batal',
            icon: '📊',
            tone: 'success'
        });
        if (!ok) return;

        try {
            const dataArray = list.map((d, idx) => {
                const dok = d.dokumen || {};
                const skorDom = SPMB.calculateFinalScore('Domisili', (d.skor?.jarak || 0) + (d.skor?.usia || 0), 0, 0).toFixed(2);
                const skorPres = SPMB.calculateFinalScore('Prestasi', 0, d.rataRapor, d.poinSertifikat).toFixed(2);
                const certStr = Array.isArray(d.sertifikat) ? d.sertifikat.map((s, i) => `${i + 1}. ${s.nama} (${s.tingkat})`).join('\n') : '';

                return {
                    'No': idx + 1,
                    'NISN': d.nisn || '',
                    'Nama Lengkap': d.namaLengkap || '',
                    'Jenis Kelamin': d.jenisKelamin || '',
                    'Tempat Lahir': d.tempatLahir || '',
                    'Tanggal Lahir': d.tanggalLahir || '',
                    'Agama': d.agama || '',
                    'Tinggal Bersama': d.tinggalBersama || d.tinggalbersama || '',
                    'Asal Sekolah': d.asalSekolah || '',
                    'Nama Ayah': d.namaAyah || '',
                    'Status Ayah': d.statusAyah || '',
                    'Pekerjaan Ayah': d.pekerjaanAyah || '',
                    'Penghasilan Ayah': d.penghasilanAyah || 0,
                    'HP Ayah': d.hpAyah || '',
                    'Nama Ibu': d.namaIbu || '',
                    'Status Ibu': d.statusIbu || '',
                    'Pekerjaan Ibu': d.pekerjaanIbu || '',
                    'Penghasilan Ibu': d.penghasilanIbu || 0,
                    'HP Ibu': d.hpIbu || '',
                    'Nama Wali': d.namaWali || '',
                    'HP Wali': d.hpWali || '',
                    'HP Siswa': d.hpSiswa || '',
                    'Alamat Lengkap': d.alamat || '',
                    'GPS (Lat, Lng)': formatKoordinatText(d.koordinatUser),
                    'Jalur Pendaftaran': d.jalurPendaftaran || '',
                    'Sertifikat Prestasi': certStr,
                    'Poin Sertifikat': d.poinSertifikat || 0,
                    'Rapor 4.1': d.rapor41 || 0,
                    'Rapor 4.2': d.rapor42 || 0,
                    'Rapor 5.1': d.rapor51 || 0,
                    'Rapor 5.2': d.rapor52 || 0,
                    'Rapor 6.1': d.rapor61 || 0,
                    'Rata-Rata Rapor': d.rataRapor || 0,
                    'Nilai SKL (Ijazah)': d.rataIjazah || 0,
                    'TKA B.Indonesia': d.tkaBahasaIndonesia || 0,
                    'TKA Matematika': d.tkaMatematika || 0,
                    'Total TKA': d.tkaTotal || 0,
                    'Jarak Rumah (KM)': d.jarakRumah ?? 0,
                    'Skor Jarak': d.skor?.jarak != null ? Number(d.skor.jarak).toFixed(2) : 0,
                    'Skor Usia': d.skor?.usia || 0,
                    'Skor Domisili (Jarak+Usia)': skorDom,
                    'Skor Prestasi (Rapor+Sertif)': skorPres,
                    'Skor Akhir': d.skorAkhir ?? (d.jalurPendaftaran === 'Prestasi' ? skorPres : skorDom),
                    'Berkas Ijazah TK': dok.ijazahTk || dok.ijazah_tk || 'Belum Verifikasi',
                    'Berkas Ijazah MDA': dok.ijazahMda || dok.ijazah_mda || 'Belum Verifikasi',
                    'Berkas Akte': dok.akte || 'Belum Verifikasi',
                    'Berkas KK': dok.kk || 'Belum Verifikasi',
                    'Berkas KIP/PIP': dok.kip === 'Ada' ? `Ada (${dok.kipNo || '-'})` : (dok.kip || 'Belum Verifikasi'),
                    'Berkas Domisili': dok.domisili || 'Belum Verifikasi',
                    'Berkas SKTM': dok.sktm || 'Belum Verifikasi',
                    'Berkas Sertifikat': dok.prestasi || dok.sertifikat || 'Belum Verifikasi',
                    'Kemampuan Membaca': d.membaca || dok.membaca || 'Belum Diuji',
                    'Status Verifikasi': d.verifikasi || 'Belum',
                    'Verifikator': d.verifikator || '',
                    'Status Kelulusan': d.status || 'Terdaftar'
                };
            });

            const ws = global.XLSX.utils.json_to_sheet(dataArray);
            const wb = global.XLSX.utils.book_new();
            global.XLSX.utils.book_append_sheet(wb, ws, 'Database Pendaftar');
            global.XLSX.writeFile(wb, `Data_Pendaftar_SPMB_${SPMB_CONFIG.tahun}.xlsx`);
            app.showToast(`Export Excel (${list.length} siswa) berhasil diunduh.`, 'success');
        } catch (err) {
            app.showToast('Gagal mengekspor Excel: ' + err.message, 'error');
        }
    }

    async function backupJsonFromCache() {
        const app = getApp();
        const list = app?.state.allPendaftar || [];
        if (!list.length) {
            app?.showToast('Tidak ada data pendaftar untuk dibackup.', 'warning');
            return;
        }

        const ok = await app.confirmAction({
            title: 'Backup Data ke JSON',
            message: `Unduh backup mentah ${list.length} data pendaftar ke format JSON (0 read Firestore)?`,
            confirmLabel: 'Ya, Unduh JSON',
            cancelLabel: 'Batal',
            icon: '💾',
            tone: 'primary'
        });
        if (!ok) return;

        try {
            const blob = new Blob([JSON.stringify(list, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `Backup_Pendaftar_SPMB_${SPMB_CONFIG.tahun}.json`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
            app.showToast(`Backup JSON (${list.length} siswa) berhasil diunduh.`, 'success');
        } catch (err) {
            app.showToast('Gagal membuat backup JSON: ' + err.message, 'error');
        }
    }

    global.initCetakView = initCetakView;
    global.switchCetakTab = switchCetakTab;
    global.loadCetakRekap = loadCetakRekap;
    global.printCetakArea = printCetakArea;
    global.filterCetakIndividu = filterCetakIndividu;
    global.goCetakIndividuPage = goCetakIndividuPage;
    global.previewCetakIndividu = previewCetakIndividu;
    global.exportExcelFromCache = exportExcelFromCache;
    global.backupJsonFromCache = backupJsonFromCache;
})(window);
