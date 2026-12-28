// ============================================================
// MODUL STATISTIK VERIFIKATOR & HONOR — SPMB SMPN 1 BANDAR SEIKIJANG
// Terbuka untuk seluruh panitia (Admin & Verifikator) sebagai leaderboard.
// ============================================================

(function (global) {
    'use strict';

    function loadVerifikatorData() {
        const app = global.AdminApp;
        if (!app) return;
        const { state } = app;
        const tbody = document.getElementById('verifikatorTableBody');
        const tarifLabel = document.getElementById('verifTarifLabel');
        if (!tbody) return;

        const fmtCurrency = (n) => new Intl.NumberFormat('id-ID', {
            style: 'currency',
            currency: 'IDR',
            minimumFractionDigits: 0
        }).format(n);

        if (tarifLabel) {
            tarifLabel.textContent = fmtCurrency(state.currentHonorTarif);
        }

        const mapPanitia = new Map();
        state.allPanitia.forEach(p => {
            const mail = SPMB.normalizeEmail(p.email || p.id);
            if (mail) mapPanitia.set(mail, { email: mail, nama: p.nama || mail, role: p.role || 'verifikator' });
        });
        state.allPendaftar.forEach(d => {
            const vMail = SPMB.normalizeEmail(d.verifikator);
            if (vMail && !mapPanitia.has(vMail)) {
                mapPanitia.set(vMail, { email: vMail, nama: vMail, role: 'verifikator' });
            }
            const lMail = SPMB.normalizeEmail(d.lockedBy);
            if (lMail && !mapPanitia.has(lMail)) {
                mapPanitia.set(lMail, { email: lMail, nama: lMail, role: 'verifikator' });
            }
        });

        const rows = Array.from(mapPanitia.values()).map(p => {
            const selesai = state.allPendaftar.filter(d => d.verifikasi === 'Sudah' && SPMB.normalizeEmail(d.verifikator) === p.email).length;
            const proses = state.allPendaftar.filter(d => SPMB.normalizeEmail(d.lockedBy) === p.email).length;
            const honor = selesai * state.currentHonorTarif;
            return { ...p, selesai, proses, honor };
        });

        rows.sort((a, b) => b.selesai - a.selesai || b.proses - a.proses || a.email.localeCompare(b.email));

        const totalDokSelesai = rows.reduce((sum, r) => sum + r.selesai, 0);
        const totalHonorAll = rows.reduce((sum, r) => sum + r.honor, 0);
        const sumDokEl = document.getElementById('verifTotalSelesai');
        const sumHonorEl = document.getElementById('verifTotalHonor');
        if (sumDokEl) sumDokEl.textContent = totalDokSelesai.toLocaleString('id-ID');
        if (sumHonorEl) sumHonorEl.textContent = fmtCurrency(totalHonorAll);

        if (rows.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" class="px-6 py-12 text-center text-slate-400">Belum ada data panitia. Admin dapat menambahkan di menu Pengaturan Sistem.</td></tr>';
            return;
        }

        const myEmail = app.currentEmail();
        const maxSelesai = Math.max(1, rows[0]?.selesai || 1);

        tbody.innerHTML = rows.map((row, idx) => {
            const isMe = row.email === myEmail;
            const medal = idx === 0 && row.selesai > 0 ? '🥇' : idx === 1 && row.selesai > 0 ? '🥈' : idx === 2 && row.selesai > 0 ? '🥉' : `${idx + 1}`;
            const barWidth = row.selesai > 0 ? Math.max(6, Math.round((row.selesai / maxSelesai) * 100)) : 0;

            return `
                <tr class="${isMe ? 'bg-blue-50/70' : 'hover:bg-slate-50'} transition-colors">
                    <td class="px-5 py-4 text-center font-bold text-slate-600 tabular-nums">${medal}</td>
                    <td class="px-5 py-4">
                        <div class="font-semibold text-slate-900 flex items-center gap-2">
                            <span>${SPMB.escapeHtml(row.nama)}</span>
                            ${isMe ? '<span class="px-2 py-0.5 bg-blue-100 text-blue-800 rounded-full text-[10px] font-bold">Anda</span>' : ''}
                        </div>
                        <div class="text-xs text-slate-400 font-mono mt-0.5">${SPMB.escapeHtml(row.email)}</div>
                        <div class="mt-2 h-1.5 w-36 bg-slate-100 rounded-full overflow-hidden">
                            <div class="h-full bg-blue-700 rounded-full transition-all" style="width:${barWidth}%"></div>
                        </div>
                    </td>
                    <td class="px-5 py-4 text-center">
                        <span class="inline-flex px-2.5 py-1 rounded-full text-xs font-semibold tabular-nums ${row.proses > 0 ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'bg-slate-100 text-slate-400'}">${row.proses} Proses</span>
                    </td>
                    <td class="px-5 py-4 text-center">
                        <span class="inline-flex px-3 py-1 rounded-full text-xs font-bold tabular-nums bg-indigo-50 text-indigo-800 border border-indigo-200">${row.selesai} Dokumen</span>
                    </td>
                    <td class="px-5 py-4 text-right font-bold text-emerald-700 tabular-nums">${SPMB.escapeHtml(fmtCurrency(row.honor))}</td>
                </tr>
            `;
        }).join('');
    }

    global.loadVerifikatorData = loadVerifikatorData;
})(window);
