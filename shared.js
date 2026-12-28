// ============================================================
// SHARED UTILITIES — SPMB SMPN 1 BANDAR SEIKIJANG
// Satu sumber kebenaran untuk keamanan HTML, skor, sorting, dan role.
// ============================================================

(function (global) {
    'use strict';

    /**
     * Escape string untuk mencegah Stored XSS saat merender ke innerHTML.
     */
    function escapeHtml(value) {
        if (value === null || value === undefined) return '';
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    /**
     * Parse tanggal kalender YYYY-MM-DD secara aman tanpa pergeseran timezone.
     * Memakai Temporal.PlainDate jika didukung browser, dengan fallback integer split.
     */
    function parsePlainDateParts(dateStr) {
        if (!dateStr || typeof dateStr !== 'string') return null;
        const trimmed = dateStr.trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;

        if (typeof global.Temporal !== 'undefined' && global.Temporal.PlainDate) {
            try {
                const pd = global.Temporal.PlainDate.from(trimmed);
                return { year: pd.year, month: pd.month, day: pd.day };
            } catch (_) {
                return null;
            }
        }

        const parts = trimmed.split('-');
        const year = parseInt(parts[0], 10);
        const month = parseInt(parts[1], 10);
        const day = parseInt(parts[2], 10);
        if (isNaN(year) || isNaN(month) || isNaN(day) || month < 1 || month > 12 || day < 1 || day > 31) {
            return null;
        }
        return { year, month, day };
    }

    /**
     * Jarak garis lurus (KM) antara dua titik koordinat GPS (Haversine).
     */
    function haversineDistance(lat1, lon1, lat2, lon2) {
        const R = 6371;
        const dLat = (lat2 - lat1) * Math.PI / 180;
        const dLon = (lon2 - lon1) * Math.PI / 180;
        const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return R * c;
    }

    /**
     * Hitung skor jarak (maks 85 poin, 0 jika >= 42.5 KM).
     */
    function calculateDistanceScore(distanceKm) {
        const maxKm = SPMB_CONFIG.skor.maxDistanceKm;
        const maxScore = SPMB_CONFIG.skor.maxDistanceScore;
        if (distanceKm === null || distanceKm === undefined || isNaN(distanceKm) || distanceKm < 0) return 0;
        if (distanceKm >= maxKm) return 0;
        const score = maxScore * (1 - (distanceKm / maxKm));
        return Math.round(score * 100) / 100;
    }

    /**
     * Hitung skor usia berdasarkan tanggal referensi (1 Juli 2027), maks 15 poin.
     */
    function calculateAgeScore(tanggalLahirStr) {
        const birth = parsePlainDateParts(tanggalLahirStr);
        const ref = parsePlainDateParts(SPMB_CONFIG.batasUsia.referensiTanggal);
        if (!birth || !ref) return 0;

        let age = ref.year - birth.year;
        const monthDiff = ref.month - birth.month;
        if (monthDiff < 0 || (monthDiff === 0 && ref.day < birth.day)) {
            age--;
        }
        return Math.max(0, Math.min(SPMB_CONFIG.skor.maxAgeScore, age));
    }

    /**
     * Hitung total poin sertifikat prestasi.
     */
    function calculateCertificatePoints(sertifikatList) {
        if (!Array.isArray(sertifikatList)) return 0;
        const bobot = SPMB_CONFIG.skor.poinSertifikat;
        let poin = 0;
        sertifikatList.forEach(s => {
            const t = (s && s.tingkat ? String(s.tingkat) : '').toLowerCase();
            if (t.includes('kabupaten')) poin += bobot.kabupaten;
            else if (t.includes('provinsi')) poin += bobot.provinsi;
            else if (t.includes('nasional')) poin += bobot.nasional;
            else if (t.includes('internasional')) poin += bobot.internasional;
        });
        return poin;
    }

    /**
     * Hitung skor akhir sesuai jalur pendaftaran (dibulatkan 2 desimal).
     */
    function calculateFinalScore(jalur, skorDomisiliTotal, rataRapor, poinSertifikat) {
        const raw = jalur === 'Prestasi'
            ? (Number(rataRapor) || 0) + (Number(poinSertifikat) || 0)
            : (Number(skorDomisiliTotal) || 0);
        return Math.round(raw * 100) / 100;
    }

    /**
     * Bangun proyeksi dokumen publik untuk koleksi `hasil_seleksi/{nisn}`.
     * HANYA memuat field non-sensitif (ZERO PII: tanpa HP, gaji, alamat, GPS, KIP/SKTM).
     * Nilai numerik & enum dinormalisasi agar data lama 2026 juga selalu valid saat sinkronisasi.
     */
    function clampNumber(val, min, max) {
        const n = Number(val);
        if (!isFinite(n) || isNaN(n)) return min;
        return Math.max(min, Math.min(max, Math.round(n * 100) / 100));
    }

    function buildPublicSelectionDoc(data) {
        const nama = String(data.namaLengkap || '-').trim().slice(0, 120) || '-';
        const skorJarak = clampNumber(data.skor?.jarak, 0, 85);
        const skorUsia = clampNumber(data.skor?.usia, 0, 15);
        const skorTotal = clampNumber(skorJarak + skorUsia, 0, 100);
        const rataRapor = clampNumber(data.rataRapor, 0, 100);
        const rataIjazah = clampNumber(data.rataIjazah, 0, 100);
        const tkaTotal = clampNumber(data.tkaTotal, 0, 200);
        const poinSertifikat = clampNumber(data.poinSertifikat, 0, 150);

        const validJalurs = ['Domisili', 'Prestasi', 'Afirmasi', 'Mutasi'];
        const jalur = validJalurs.includes(data.jalurPendaftaran) ? data.jalurPendaftaran : 'Domisili';
        const skorAkhir = clampNumber(calculateFinalScore(jalur, skorTotal, rataRapor, poinSertifikat), 0, 250);

        const validVerif = ['Belum', 'Proses', 'Sudah'];
        const verifikasi = validVerif.includes(data.verifikasi) ? data.verifikasi : 'Belum';

        const validStatus = ['terdaftar', 'Terdaftar', 'Diterima', 'Ditolak', 'Lulus', 'Tidak Lulus'];
        const status = validStatus.includes(data.status) ? data.status : 'terdaftar';

        return {
            nisn: String(data.nisn || data.id || '').trim().slice(0, 30),
            jalurPendaftaran: jalur,
            namaLengkap: nama,
            namaLengkap_lower: nama.toLowerCase(),
            asalSekolah: String(data.asalSekolah || '-').trim().slice(0, 120),
            tkaTotal: tkaTotal,
            rataIjazah: rataIjazah,
            rataRapor: rataRapor,
            poinSertifikat: poinSertifikat,
            skor: {
                jarak: skorJarak,
                usia: skorUsia,
                total: skorTotal
            },
            skorAkhir: skorAkhir,
            verifikasi: verifikasi,
            status: status
        };
    }

    /**
     * Urutkan pendaftar secara konsisten di seluruh halaman (Admin, Manajemen, Rekap, Publik).
     */
    function sortApplicantsByJalur(list, jalur) {
        const cloned = [...list];
        if (jalur === 'Prestasi') {
            cloned.sort((a, b) => {
                const presA = calculateFinalScore('Prestasi', 0, a.rataRapor, a.poinSertifikat);
                const presB = calculateFinalScore('Prestasi', 0, b.rataRapor, b.poinSertifikat);
                if (presB !== presA) return presB - presA;
                const tkaDiff = (Number(b.tkaTotal) || 0) - (Number(a.tkaTotal) || 0);
                if (tkaDiff !== 0) return tkaDiff;
                const sklDiff = (Number(b.rataIjazah) || 0) - (Number(a.rataIjazah) || 0);
                if (sklDiff !== 0) return sklDiff;
                return (a.namaLengkap || '').localeCompare(b.namaLengkap || '', 'id');
            });
        } else if (jalur === 'Domisili' || jalur === 'Afirmasi' || jalur === 'Mutasi') {
            cloned.sort((a, b) => {
                const domA = Math.round(((Number(a.skor?.jarak) || 0) + (Number(a.skor?.usia) || 0)) * 100) / 100;
                const domB = Math.round(((Number(b.skor?.jarak) || 0) + (Number(b.skor?.usia) || 0)) * 100) / 100;
                if (domB !== domA) return domB - domA;
                const sklDiff = (Number(b.rataIjazah) || 0) - (Number(a.rataIjazah) || 0);
                if (sklDiff !== 0) return sklDiff;
                return (a.namaLengkap || '').localeCompare(b.namaLengkap || '', 'id');
            });
        } else {
            cloned.sort((a, b) => (a.namaLengkap || '').localeCompare(b.namaLengkap || '', 'id'));
        }
        return cloned;
    }

    /**
     * Hapus nilai undefined, NaN, Infinity sebelum menulis ke Firestore.
     */
    function sanitizeFirestoreData(obj) {
        const clean = {};
        for (const [key, value] of Object.entries(obj)) {
            if (value === undefined || value === Infinity || value === -Infinity) continue;
            if (typeof value === 'number' && isNaN(value)) continue;
            if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
                clean[key] = sanitizeFirestoreData(value);
            } else {
                clean[key] = value;
            }
        }
        return clean;
    }

    /**
     * Format input mata uang Rupiah (pemisah ribuan titik).
     */
    function formatRupiahInput(el) {
        const raw = el.value.replace(/[^0-9]/g, '');
        el.value = raw ? parseInt(raw, 10).toLocaleString('id-ID') : '';
    }

    /**
     * Parse teks format Rupiah menjadi angka.
     */
    function parseCurrencyValue(str) {
        if (!str) return 0;
        const parsed = parseFloat(String(str).replace(/\./g, '').replace(/[^0-9]/g, ''));
        return isNaN(parsed) ? 0 : parsed;
    }

    /**
     * Bersihkan input desimal agar hanya memiliki maksimal 1 titik desimal (mencegah "85.5.5").
     */
    function sanitizeDecimalInput(el) {
        let v = el.value.replace(/,/g, '.').replace(/[^0-9.]/g, '');
        const firstDot = v.indexOf('.');
        if (firstDot !== -1) {
            v = v.slice(0, firstDot + 1) + v.slice(firstDot + 1).replace(/\./g, '');
        }
        el.value = v;
    }

    /**
     * Validasi nilai numerik opsional pada rentang 0-100.
     */
    function isValidScoreOptional(str) {
        const trimmed = String(str || '').trim();
        if (trimmed === '') return true;
        const n = Number(trimmed);
        return !isNaN(n) && n >= 0 && n <= 100;
    }

    /**
     * Debounce fungsi untuk menghemat query pencarian.
     */
    function debounce(fn, delayMs) {
        let timer = null;
        return function (...args) {
            if (timer) clearTimeout(timer);
            timer = setTimeout(() => fn.apply(this, args), delayMs);
        };
    }

    /**
     * Normalisasi email menjadi huruf kecil & trim.
     */
    function normalizeEmail(email) {
        return String(email || '').trim().toLowerCase();
    }

    /**
     * Deteksi peran pengguna yang login: 'admin', 'verifikator', atau null (tidak berwenang).
     */
    async function resolvePanitiaRole(db, user) {
        if (!user || !user.email) return null;
        const email = normalizeEmail(user.email);
        if (email === normalizeEmail(SPMB_CONFIG.adminUtama)) {
            return { role: 'admin', email, nama: 'Admin Utama', isBootstrapAdmin: true };
        }
        try {
            const snap = await db.collection('panitia').doc(email).get();
            if (snap.exists) {
                const data = snap.data();
                if (data.aktif === true && (data.role === 'admin' || data.role === 'verifikator')) {
                    return { role: data.role, email, nama: data.nama || email, isBootstrapAdmin: false };
                }
            }
        } catch (err) {
            console.error('Gagal memeriksa peran panitia:', err);
        }
        return null;
    }

    /**
     * Muat pengaturan sistem publik dari `pengaturan/spmb` dengan fallback aman.
     */
    async function loadSpmbSettings(db) {
        const defaults = { ...SPMB_CONFIG.defaultPengaturan };
        try {
            const snap = await db.collection('pengaturan').doc('spmb').get();
            if (snap.exists) {
                return { ...defaults, ...snap.data(), _exists: true };
            }
        } catch (err) {
            console.warn('Menggunakan pengaturan fallback:', err.message);
        }
        return { ...defaults, _exists: false };
    }

    /**
     * Muat tarif honor verifikasi dari `pengaturan/honor` (khusus panitia).
     */
    async function loadHonorTarif(db) {
        try {
            const snap = await db.collection('pengaturan').doc('honor').get();
            if (snap.exists && typeof snap.data().tarifVerifikasi === 'number') {
                return snap.data().tarifVerifikasi;
            }
        } catch (err) {
            console.warn('Menggunakan tarif honor default:', err.message);
        }
        return SPMB_CONFIG.tarifVerifikasiDefault;
    }

    /**
     * Format tanggal ISO ke tampilan lokal Indonesia.
     */
    function formatDateIndo(isoString) {
        if (!isoString) return '-';
        try {
            const d = new Date(isoString);
            if (isNaN(d.getTime())) return isoString;
            return d.toLocaleDateString('id-ID', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });
        } catch (_) {
            return isoString;
        }
    }

    // Export ke global window
    global.SPMB = {
        escapeHtml,
        parsePlainDateParts,
        haversineDistance,
        calculateDistanceScore,
        calculateAgeScore,
        calculateCertificatePoints,
        calculateFinalScore,
        buildPublicSelectionDoc,
        sortApplicantsByJalur,
        sanitizeFirestoreData,
        formatRupiahInput,
        parseCurrencyValue,
        sanitizeDecimalInput,
        isValidScoreOptional,
        debounce,
        normalizeEmail,
        resolvePanitiaRole,
        loadSpmbSettings,
        loadHonorTarif,
        formatDateIndo
    };
})(window);
