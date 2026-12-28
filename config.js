const firebaseConfig = {
    apiKey: "AIzaSyBdkf6-EzUHc7AIrwOUz9KdAYlUBmz0QVA",
    authDomain: "spmb26-a40eb.firebaseapp.com",
    projectId: "spmb26-a40eb",
    storageBucket: "spmb26-a40eb.firebasestorage.app",
    messagingSenderId: "657771871334",
    appId: "1:657771871334:web:108066841d19d820ae41a7"
};

// Fallback lokal jika dokumen pengaturan/spmb di Firestore belum dibuat.
// Status pendaftaran, tampilan hasil seleksi, dan metode hasil sekarang
// dapat diatur langsung dari menu "Pengaturan Sistem" di Admin Panel.
const STATUS_PENDAFTARAN_DIBUKA = true;

// Konfigurasi terpusat SPMB — cukup ubah di file ini untuk penyesuaian tahunan.
const SPMB_CONFIG = {
    tahun: 2027,
    tahunAjaran: "2027/2028",
    namaSekolah: "SMPN 1 Bandar Seikijang",
    namaSekolahResmi: "SMP Negeri 1 Bandar Seikijang",
    kabupaten: "Kabupaten Pelalawan",

    // Email Admin Utama (bootstrap role admin)
    adminUtama: "andrifernanda93@guru.smp.belajar.id",

    // Jadwal pendaftaran (sesuaikan dengan juknis resmi SPMB 2027)
    jadwalLabel: "15, 17 & 18 Juni 2027",
    jadwalHari: [
        { tanggal: "15", label: "15 Juni 2027", keterangan: "Selasa — Hari Pertama" },
        { tanggal: "17", label: "17 Juni 2027", keterangan: "Kamis — Hari Kedua" },
        { tanggal: "18", label: "18 Juni 2027", keterangan: "Jumat — Hari Ketiga" }
    ],

    // Kuota penerimaan per jalur
    kuota: {
        Domisili: 96,
        Prestasi: 48,
        Afirmasi: 38,
        Mutasi: 10,
        total: 192
    },

    // Koordinat resmi sekolah (Lintang Utara = positif)
    sekolahKoordinat: {
        lat: 0.4263211352187949,
        lng: 101.64661693254462
    },

    // Batas usia sesuai Permendikbud: maks 15 tahun pada 1 Juli 2027
    batasUsia: {
        referensiTanggal: "2027-07-01",
        referensiLabel: "1 Juli 2027",
        minTanggalLahir: "2012-07-01",
        maxTanggalLahir: "2018-12-31"
    },

    // Parameter pembobotan skor
    skor: {
        maxDistanceKm: 42.5,
        maxDistanceScore: 85,
        maxAgeScore: 15,
        poinSertifikat: {
            kabupaten: 4,
            provinsi: 7,
            nasional: 10,
            internasional: 15
        }
    },

    // Tarif honor default per dokumen terverifikasi (dapat diubah Admin di Pengaturan)
    tarifVerifikasiDefault: 15000,

    // Visitor counter endpoint
    visitorCounterUrl: "https://api.counterapi.dev/v1/smpn1bansei/spmb2027/up",

    // Pengaturan default sebelum dokumen pengaturan/spmb disimpan Admin
    defaultPengaturan: {
        pendaftaranDibuka: STATUS_PENDAFTARAN_DIBUKA,
        tampilkanHasil: false,
        metodeHasil: "nisn", // "peringkat" | "nisn"
        totalPendaftar: 0
    }
};
