// ============================================================
// MODUL INPUT MANUAL NATIVE — SPMB SMPN 1 BANDAR SEIKIJANG
// Berjalan langsung di dalam admin.html (tanpa iframe / bug auth file://).
// Hemat kuota: cek NISN dari cache lokal terlebih dahulu & update lokal
// langsung setelah simpan tanpa mengunduh ulang seluruh koleksi pendaftar.
// ============================================================

(function (global) {
    'use strict';

    let manualNisnLocked = false;
    let manualIsSubmitting = false;
    let manualCertCounter = 0;

    function getApp() {
        return global.AdminApp;
    }

    function initManualView() {
        const tgl = document.getElementById('manTanggalLahir');
        if (tgl) {
            tgl.min = SPMB_CONFIG.batasUsia.minTanggalLahir;
            tgl.max = SPMB_CONFIG.batasUsia.maxTanggalLahir;
        }
        const gmaps = document.getElementById('manLinkGmapsSekolah');
        if (gmaps) {
            gmaps.href = `https://www.google.com/maps?q=${SPMB_CONFIG.sekolahKoordinat.lat},${SPMB_CONFIG.sekolahKoordinat.lng}`;
        }
        toggleManualWali();
    }

    function handleManualKoordinat() {
        const val = (document.getElementById('manPasteKoordinat')?.value || '').trim();
        const resultEl = document.getElementById('manGpsResult');
        const distEl = document.getElementById('manGpsDistanceValue');

        if (!val) {
            resetManualGps();
            return;
        }

        const parts = val.split(',');
        if (parts.length === 2) {
            const lat = parseFloat(parts[0]);
            const lng = parseFloat(parts[1]);
            if (!isNaN(lat) && !isNaN(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
                const dist = SPMB.haversineDistance(lat, lng, SPMB_CONFIG.sekolahKoordinat.lat, SPMB_CONFIG.sekolahKoordinat.lng);
                const distRounded = Math.round(dist * 100) / 100;
                document.getElementById('manLatUser').value = lat;
                document.getElementById('manLngUser').value = lng;
                document.getElementById('manJarakRumah').value = distRounded;
                if (distEl) distEl.textContent = distRounded;
                resultEl?.classList.remove('hidden');
                return;
            }
        }
        resetManualGps();
    }

    function resetManualGps() {
        ['manLatUser', 'manLngUser', 'manJarakRumah'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = '';
        });
        document.getElementById('manGpsResult')?.classList.add('hidden');
    }

    function toggleManualWali() {
        const chk = document.getElementById('manAktifkanWali');
        const nama = document.getElementById('manNamaWali');
        const hp = document.getElementById('manHpWali');
        const wrap = document.getElementById('manWaliWrap');
        if (!chk || !nama || !hp) return;

        const active = chk.checked;
        nama.disabled = !active;
        hp.disabled = !active;
        if (!active) {
            nama.value = '';
            hp.value = '';
        }
        wrap?.classList.toggle('opacity-60', !active);
    }

    function toggleManualSekolahLainnya() {
        const sel = document.getElementById('manAsalSekolah')?.value || '';
        const box = document.getElementById('manSekolahLainnyaWrap');
        box?.classList.toggle('hidden', sel !== 'Lainnya');
        if (sel !== 'Lainnya') {
            const inp = document.getElementById('manAsalSekolahLainnya');
            if (inp) inp.value = '';
        }
    }

    function manSafeFloat(id) {
        const v = parseFloat(document.getElementById(id)?.value);
        return isNaN(v) ? 0 : v;
    }

    function tambahManualSertifikat() {
        const container = document.getElementById('manSertifikatContainer');
        if (!container) return;
        if (container.children.length >= 10) {
            getApp()?.showToast('Maksimal 10 sertifikat prestasi.', 'warning');
            return;
        }
        manualCertCounter++;
        const id = manualCertCounter;
        const div = document.createElement('div');
        div.id = `manCertRow_${id}`;
        div.className = 'flex flex-col sm:flex-row gap-2 items-stretch sm:items-center bg-slate-50 p-2.5 rounded-xl border border-slate-200';
        div.innerHTML = `
            <input type="text" id="manCertNama_${id}" maxlength="120" placeholder="Nama Sertifikat / Prestasi" class="flex-1 px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm outline-none focus:ring-2 focus:ring-blue-600">
            <select id="manCertTingkat_${id}" class="sm:w-44 px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm outline-none focus:ring-2 focus:ring-blue-600">
                <option value="">— Tingkat —</option>
                <option value="Kabupaten/Kota">Kabupaten/Kota</option>
                <option value="Provinsi">Provinsi</option>
                <option value="Nasional">Nasional</option>
                <option value="Internasional">Internasional</option>
            </select>
            <button type="button" onclick="hapusManualSertifikat(${id})" class="px-2.5 py-2 text-red-600 hover:bg-red-50 rounded-lg text-xs font-semibold transition" aria-label="Hapus sertifikat">🗑️</button>
        `;
        container.appendChild(div);
    }

    function hapusManualSertifikat(id) {
        document.getElementById(`manCertRow_${id}`)?.remove();
    }

    function getManualSertifikat() {
        const rows = document.getElementById('manSertifikatContainer')?.children || [];
        const list = [];
        for (let i = 0; i < rows.length; i++) {
            const id = rows[i].id.split('_')[1];
            const nama = document.getElementById(`manCertNama_${id}`)?.value.trim() || '';
            const tingkat = document.getElementById(`manCertTingkat_${id}`)?.value || '';
            if (nama && tingkat) list.push({ nama, tingkat });
        }
        return list;
    }

    // Cek NISN hemat kuota: periksa cache lokal terlebih dahulu (0 read jika sudah ada),
    // lalu konfirmasi 1-doc get ke nisn_terdaftar/{nisn}.
    async function cekNisnManual() {
        const app = getApp();
        const input = document.getElementById('manNisn');
        const btn = document.getElementById('btnManCekNisn');
        const btnGanti = document.getElementById('btnManGantiNisn');
        const fieldset = document.getElementById('manFormUtama');
        const nisn = (input?.value || '').trim();

        if (!/^\d{10}$/.test(nisn)) {
            app.showToast('NISN harus tepat 10 digit angka.', 'error');
            input?.focus();
            return;
        }

        // 1. Cek cache memori dulu (0 read Firestore!)
        if (app.state.allPendaftar.some(p => String(p.nisn || p.id) === nisn)) {
            app.showToast(`NISN ${nisn} sudah terdaftar di database!`, 'error', 5000);
            if (fieldset) fieldset.disabled = true;
            manualNisnLocked = false;
            return;
        }

        btn.disabled = true;
        btn.textContent = 'Mengecek...';
        try {
            // 2. Verifikasi 1-doc ringan ke nisn_terdaftar/{nisn} untuk mencegah duplikat realtime
            const snap = await app.db.collection('nisn_terdaftar').doc(nisn).get();
            if (snap.exists) {
                app.showToast(`NISN ${nisn} sudah terdaftar di server! Klik Segarkan untuk memperbarui data.`, 'error', 5000);
                if (fieldset) fieldset.disabled = true;
                manualNisnLocked = false;
            } else {
                app.showToast(`NISN ${nisn} tersedia. Silakan lengkapi formulir.`, 'success');
                if (fieldset) fieldset.disabled = false;
                input.readOnly = true;
                manualNisnLocked = true;
                btn.classList.add('hidden');
                btnGanti?.classList.remove('hidden');
                toggleManualWali();
            }
        } catch (err) {
            app.showToast('Gagal memeriksa NISN: ' + err.message, 'error');
            manualNisnLocked = false;
        } finally {
            btn.textContent = 'Cek NISN';
            btn.disabled = manualNisnLocked;
        }
    }

    function gantiNisnManual() {
        manualNisnLocked = false;
        const input = document.getElementById('manNisn');
        const btn = document.getElementById('btnManCekNisn');
        const btnGanti = document.getElementById('btnManGantiNisn');
        const fieldset = document.getElementById('manFormUtama');

        if (input) { input.readOnly = false; input.focus(); }
        if (fieldset) fieldset.disabled = true;
        if (btn) { btn.disabled = false; btn.classList.remove('hidden'); }
        btnGanti?.classList.add('hidden');
    }

    function resetManualForm(showMsg = false) {
        document.getElementById('manualForm')?.reset();
        const fieldset = document.getElementById('manFormUtama');
        if (fieldset) fieldset.disabled = true;
        manualNisnLocked = false;

        const input = document.getElementById('manNisn');
        if (input) { input.readOnly = false; input.disabled = false; }
        const btn = document.getElementById('btnManCekNisn');
        if (btn) { btn.disabled = false; btn.classList.remove('hidden'); }
        document.getElementById('btnManGantiNisn')?.classList.add('hidden');

        resetManualGps();
        const certBox = document.getElementById('manSertifikatContainer');
        if (certBox) certBox.innerHTML = '';
        manualCertCounter = 0;
        document.getElementById('manSekolahLainnyaWrap')?.classList.add('hidden');
        const chkWali = document.getElementById('manAktifkanWali');
        if (chkWali) chkWali.checked = false;
        toggleManualWali();
        document.getElementById('manSuccessBanner')?.classList.add('hidden');

        if (showMsg) getApp()?.showToast('Formulir input manual direset.', 'info');
    }

    async function submitManualForm(e) {
        e.preventDefault();
        if (manualIsSubmitting) return;
        const app = getApp();
        const val = (id) => (document.getElementById(id)?.value || '').trim();

        const nisn = val('manNisn');
        const jalurVal = val('manJalur');
        const jarakStr = val('manJarakRumah');
        const namaLengkap = val('manNamaLengkap');
        const jk = val('manJenisKelamin');
        const agama = val('manAgama');
        const tempatLahir = val('manTempatLahir');
        const tglLahirVal = val('manTanggalLahir');
        const namaAyah = val('manNamaAyah');
        const statusAyah = val('manStatusAyah');
        const namaIbu = val('manNamaIbu');
        const statusIbu = val('manStatusIbu');
        const alamat = val('manAlamat');
        const tinggalBersama = document.querySelector('input[name="manTinggalBersama"]:checked')?.value || '';
        const asalSekolahSel = val('manAsalSekolah');
        const asalSekolah = asalSekolahSel === 'Lainnya' ? val('manAsalSekolahLainnya') : asalSekolahSel;

        if (!manualNisnLocked || !/^\d{10}$/.test(nisn)) {
            app.showToast('Cek dan kunci 10 digit NISN terlebih dahulu.', 'error');
            return;
        }
        if (!jarakStr) {
            app.showToast('Paste koordinat GPS Google Maps (Lat, Lng) terlebih dahulu.', 'error');
            document.getElementById('manPasteKoordinat')?.focus();
            return;
        }
        if (!alamat || !tinggalBersama || !jalurVal || namaLengkap.length < 2 || !jk || !agama || !tempatLahir || !tglLahirVal || !namaAyah || !statusAyah || !namaIbu || !statusIbu || !asalSekolah) {
            app.showToast('Mohon lengkapi seluruh kolom wajib bertanda bintang (*).', 'error');
            return;
        }
        if (tglLahirVal < SPMB_CONFIG.batasUsia.minTanggalLahir || tglLahirVal > SPMB_CONFIG.batasUsia.maxTanggalLahir) {
            app.showToast(`Tanggal lahir harus antara ${SPMB_CONFIG.batasUsia.minTanggalLahir} s.d. ${SPMB_CONFIG.batasUsia.maxTanggalLahir}.`, 'error');
            return;
        }

        const scoreIds = ['manRataIjazah', 'manRapor41', 'manRapor42', 'manRapor51', 'manRapor52', 'manRapor61', 'manTkaMat', 'manTkaIndo'];
        for (const id of scoreIds) {
            if (!SPMB.isValidScoreOptional(val(id))) {
                app.showToast('Semua nilai SKL, Rapor, dan TKA harus di rentang 0–100.', 'error');
                document.getElementById(id)?.focus();
                return;
            }
        }

        manualIsSubmitting = true;
        const submitBtn = document.getElementById('btnManSubmit');
        if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Menyimpan...'; }

        const jarakVal = parseFloat(jarakStr) || 0;
        const skorJarak = SPMB.calculateDistanceScore(jarakVal);
        const skorUsia = SPMB.calculateAgeScore(tglLahirVal);
        const skorTotal = Math.round((skorJarak + skorUsia) * 100) / 100;

        const rVals = ['manRapor41', 'manRapor42', 'manRapor51', 'manRapor52', 'manRapor61'].map(manSafeFloat);
        const filledR = rVals.filter(v => v > 0);
        const rataRaporVal = filledR.length ? Math.round((filledR.reduce((a, b) => a + b, 0) / filledR.length) * 100) / 100 : 0;

        const tkaMat = manSafeFloat('manTkaMat');
        const tkaIndo = manSafeFloat('manTkaIndo');
        const tkaTotal = Math.round((tkaMat + tkaIndo) * 100) / 100;

        const sertifikatList = getManualSertifikat();
        const poinSertifikat = SPMB.calculateCertificatePoints(sertifikatList);
        const skorAkhirVal = SPMB.calculateFinalScore(jalurVal, skorTotal, rataRaporVal, poinSertifikat);
        const waliActive = Boolean(document.getElementById('manAktifkanWali')?.checked);

        const data = {
            nisn,
            jalurPendaftaran: jalurVal,
            namaLengkap,
            namaLengkap_lower: namaLengkap.toLowerCase(),
            jenisKelamin: jk,
            agama,
            tempatLahir,
            tanggalLahir: tglLahirVal,
            namaAyah,
            statusAyah,
            pekerjaanAyah: val('manPekerjaanAyah') || null,
            penghasilanAyah: SPMB.parseCurrencyValue(val('manPenghasilanAyah')),
            namaIbu,
            statusIbu,
            pekerjaanIbu: val('manPekerjaanIbu') || null,
            penghasilanIbu: SPMB.parseCurrencyValue(val('manPenghasilanIbu')),
            hpSiswa: val('manHpSiswa') || null,
            hpAyah: val('manHpAyah') || null,
            hpIbu: val('manHpIbu') || null,
            namaWali: waliActive ? (val('manNamaWali') || null) : null,
            hpWali: waliActive ? (val('manHpWali') || null) : null,
            asalSekolah,
            sertifikat: sertifikatList,
            poinSertifikat,
            rataIjazah: manSafeFloat('manRataIjazah'),
            rapor41: rVals[0],
            rapor42: rVals[1],
            rapor51: rVals[2],
            rapor52: rVals[3],
            rapor61: rVals[4],
            rataRapor: rataRaporVal,
            tkaMatematika: tkaMat,
            tkaBahasaIndonesia: tkaIndo,
            tkaTotal,
            alamat,
            tinggalBersama,
            jarakRumah: jarakVal,
            koordinatUser: {
                lat: parseFloat(val('manLatUser')) || null,
                lng: parseFloat(val('manLngUser')) || null
            },
            koordinatSekolah: { ...SPMB_CONFIG.sekolahKoordinat },
            skor: { jarak: skorJarak, usia: skorUsia, total: skorTotal },
            skorAkhir: skorAkhirVal,
            tanggalDaftar: new Date().toISOString(),
            verifikasi: 'Belum',
            status: 'terdaftar',
            lockedBy: null,
            lockedAt: null,
            verifikator: null,
            inputBy: app.currentEmail()
        };

        const cleanData = SPMB.sanitizeFirestoreData(data);
        const publicDoc = SPMB.buildPublicSelectionDoc(cleanData);

        try {
            const batch = app.db.batch();
            batch.set(app.db.collection('pendaftar').doc(nisn), cleanData);
            batch.set(app.db.collection('hasil_seleksi').doc(nisn), publicDoc);
            batch.set(app.db.collection('nisn_terdaftar').doc(nisn), { terdaftar: true });
            await batch.commit();

            if (app.state.currentSettings._exists) {
                try {
                    await app.db.collection('pengaturan').doc('spmb').update({
                        totalPendaftar: firebase.firestore.FieldValue.increment(1)
                    });
                } catch (counterErr) {
                    console.warn('Update counter dilewati:', counterErr);
                }
            }

            // Update cache lokal secara langsung (0 read tambahan!)
            app.addLocalItem({ id: nisn, ...cleanData });

            resetManualForm(false);
            const banner = document.getElementById('manSuccessBanner');
            const summary = document.getElementById('manSuccessSummary');
            if (summary) {
                summary.textContent = `${namaLengkap} (NISN ${nisn} · Jalur ${jalurVal}) berhasil disimpan dengan Skor Akhir ${skorAkhirVal}. Dashboard & tabel seleksi otomatis diperbarui (0 read).`;
            }
            banner?.classList.remove('hidden');
            banner?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            app.showToast(`Pendaftar ${namaLengkap} berhasil disimpan!`, 'success');
        } catch (err) {
            console.error('Submit manual error:', err);
            app.showToast('Gagal menyimpan data: ' + err.message, 'error', 6000);
        } finally {
            manualIsSubmitting = false;
            if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = '💾 Simpan Data Pendaftar'; }
        }
    }

    global.initManualView = initManualView;
    global.handleManualKoordinat = handleManualKoordinat;
    global.toggleManualWali = toggleManualWali;
    global.toggleManualSekolahLainnya = toggleManualSekolahLainnya;
    global.tambahManualSertifikat = tambahManualSertifikat;
    global.hapusManualSertifikat = hapusManualSertifikat;
    global.cekNisnManual = cekNisnManual;
    global.gantiNisnManual = gantiNisnManual;
    global.resetManualForm = resetManualForm;
    global.submitManualForm = submitManualForm;
})(window);
