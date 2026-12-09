# Arsitektur Multi-Tenant — WeighTech – Digital Weighbridge Solution

## 1. Jenis Isolasi Database yang Digunakan

Aplikasi ini menggunakan **Hierarchical Subcollection + Membership-Verified Logical Tenant Isolation** di atas **Google Cloud Firestore** (database `ai-studio-v2ptlestarienerg-491eaf30-fa7b-4551-bdd4-e829ef5a5f50`) dan **Firebase Storage** (`storage.rules`).

### Mengapa model ini dipilih (dan mengapa bukan sekadar kolom `tenant_id`)?
1. **Mempertahankan Seluruh Data Lama PT. LESTARI ENERGI ABADI (`LEA-0001`)**:
   Aplikasi sebelumnya sudah beroperasi di Firestore. Dengan tetap di Firestore dan menggunakan pemisahan hierarkis `/tenants/{tenantId}/...`, seluruh data historis `LEA-0001` dapat dibackup dan dimigrasikan secara non-destruktif tanpa membangun proyek baru atau menghapus transaksi lama.
2. **Isolasi Hierarkis + Penegakan Server-Side (Bukan Sekadar Filter Client)**:
   - Setiap perusahaan memiliki namespace path tersendiri di bawah `/tenants/{tenantId}/...`.
   - **Firestore Security Rules (`firestore.rules`)** memverifikasi identitas autentikasi pengguna (`request.auth.uid`), status aktif perusahaan (`/tenants/{tenantId}.status in ['ACTIVE', 'TRIAL']`), keanggotaan aktif pada perusahaan (`/tenants/{tenantId}/members/{request.auth.uid}`), dan konsistensi field `request.resource.data.tenantId == tenantId` pada **setiap** operasi baca, tulis, ubah, laporan, dan export.
   - Bahkan jika kode frontend dimodifikasi oleh penyerang untuk mengirim `tenantId` perusahaan lain atau menembak path `/tenants/COMP-0002/weighing_transactions` langsung ke API Firestore, server database tetap menolak dengan `PERMISSION_DENIED`.
3. **Catatan Mengenai Isolasi Fisik vs Logis**:
   - **Saat ini (Firestore)**: **Logical Tenant Isolation dengan Hierarchical Subcollections & Verified Membership Rules**.
   - **Jika di masa depan diperlukan Physical / Schema-Level Isolation**: Setiap tenant sudah memiliki boundary `tenantId` (`LEA-0001`, `COMP-0002`, ...) yang bersih, sehingga ekspor JSON per perusahaan dapat dipindahkan 1-per-1 ke database PostgreSQL / instance terpisah per perusahaan tanpa mengubah logika bisnis aplikasi.

---

## 2. Struktur Lengkap Ruang Data Multi-Tenant

### A. Koleksi Tingkat Platform
- `/platform_settings/main` — Konfigurasi global platform (nama platform, izin registrasi mandiri, paket default, pesan maintenance).
- `/platform_sequences/tenants` — Counter atomik kode perusahaan (`LEA-0001`, `COMP-0002`, `COMP-0003`, ...).
- `/company_email_registry/{emailKey}` — Registrasi unik email perusahaan untuk mencegah duplikasi pendaftaran perusahaan.
- `/platform_audit_logs/{logId}` — Audit log append-only tingkat platform (registrasi perusahaan, aktivasi/penonaktifan, perubahan paket, migrasi).
- `/users/{uid}` — Identitas global akun pengguna.
- `/users/{uid}/memberships/{tenantId}` — Daftar perusahaan yang dapat diakses oleh pengguna (untuk auto-masuk jika 1 perusahaan atau menampilkan halaman **Pilih Perusahaan** jika >1 perusahaan).
- `/pending_invites/{emailKey}/tenants/{tenantId}` — Indeks undangan karyawan lintas perusahaan.

### B. Ruang Data Terisolasi Per Perusahaan (`/tenants/{tenantId}/...`)
Setiap perusahaan memiliki subkoleksi terpisah total:
- `/tenants/{tenantId}` — Metadata perusahaan (kode, nama resmi, nama singkat, logo, alamat, kota, provinsi, kode pos, telepon, email, website, NPWP, bidang usaha, status, paket, owner, `memberCount`).
- `/tenants/{tenantId}/members/{uid}` — Anggota perusahaan beserta role RBAC (`SUPER_ADMIN`, `ADMIN`, `SUPERVISOR`, `OPERATOR`) dan status (`ACTIVE` / `INACTIVE`).
- `/tenants/{tenantId}/invites/{emailKey}` — Undangan karyawan khusus perusahaan tersebut.
- `/tenants/{tenantId}/support_grants/{adminUid}` — Izin akses bantuan sementara berbatas waktu & teraudit dari Super Admin Perusahaan untuk Platform Super Admin.
- `/tenants/{tenantId}/company_settings/main` — Profil resmi, kop tiket, logo, nama pos timbang, dan penanggung jawab perusahaan.
- `/tenants/{tenantId}/weighing_settings/scale_main` — Pengaturan indikator RS-232 (COM port, baud rate, data bits, parity, parser) dan ukuran kertas printer (A4/A5/Thermal).
- `/tenants/{tenantId}/vehicles/{id}` — Master kendaraan khusus perusahaan.
- `/tenants/{tenantId}/drivers/{id}` — Master sopir khusus perusahaan.
- `/tenants/{tenantId}/products/{id}` — Master jenis muatan khusus perusahaan.
- `/tenants/{tenantId}/suppliers/{id}` — Master supplier khusus perusahaan.
- `/tenants/{tenantId}/customers/{id}` — Master customer khusus perusahaan.
- `/tenants/{tenantId}/ticket_sequences/{YYYYMMDD}` — Urutan nomor tiket harian independen (`WB-YYYYMMDD-0001`) khusus perusahaan.
- `/tenants/{tenantId}/weighing_transactions/{ticketNumber}` — Transaksi timbang (menyimpan `tenantId`, `internalId: "{tenantId}::{ticketNumber}"`, dan `companySnapshot` permanen).
- `/tenants/{tenantId}/weighing_readings/{readingId}` — Log pembacaan mentah indikator timbangan.
- `/tenants/{tenantId}/audit_logs/{logId}` — Audit log append-only khusus perusahaan.
- `/tenants/{tenantId}/backup_logs/{logId}` — Riwayat backup, restore, dan migrasi khusus perusahaan.

### C. Isolasi File & Storage (`storage.rules`)
- `/tenants/{tenantId}/logos/{fileName}` — Hanya dapat dibaca anggota aktif perusahaan tersebut dan ditulis oleh Admin/Super Admin perusahaan tersebut.
- `/tenants/{tenantId}/tickets/{fileName}` — Hanya dapat dibaca/ditulis oleh anggota aktif perusahaan tersebut.

---

## 3. Batasan Privasi Platform Super Admin

- **Platform Super Admin** (`PlatformAdminPage`) hanya melihat metadata di `/tenants` (nama perusahaan, kode, status, paket, jumlah user, tanggal daftar), `/platform_settings`, dan `/platform_audit_logs`.
- **Platform Super Admin TIDAK memiliki akses otomatis** untuk membaca atau mengubah `/tenants/{tenantId}/weighing_transactions` maupun master data perusahaan lain.
- Jika suatu perusahaan memerlukan bantuan teknis, **Super Admin Perusahaan** dapat menerbitkan **Support Grant** berbatas waktu (2–72 jam) di menu *Manajemen User Perusahaan* dengan alasan wajib yang tercatat di Audit Log. Akses tersebut diverifikasi otomatis oleh `hasActiveSupportGrant(tenantId)` di `firestore.rules` menggunakan waktu server (`expiresAt > request.time`) dan dapat dicabut kapan saja.

---

## 4. Prosedur Migrasi Aman Data Lama (`LEA-0001`)

1. Seluruh koleksi root lama PT. LESTARI ENERGI ABADI (`weighing_transactions`, `vehicles`, `drivers`, `products`, `suppliers`, `customers`, `ticket_sequences`, `company_settings`, `weighing_settings`, `audit_logs`, `backup_logs`, `users`, `user_invites`) ditetapkan **read-only** untuk Platform Super Admin dan Super Admin `LEA-0001` di `firestore.rules` (tidak pernah dihapus).
2. Saat menjalankan **Backup & Migrasi Aman** (dari menu *Backup Database* di `LEA-0001` atau tab *Migrasi Data Lama* di Konsol Platform Super Admin):
   - Sistem otomatis mengunduh file backup JSON lengkap `PRE_MIGRATION_BACKUP_LEA-0001_<timestamp>.json` **sebelum** menulis data apa pun.
   - Seluruh dokumen lama disalin ke `/tenants/LEA-0001/...` dengan tetap mempertahankan ID, nomor tiket, berat, dan timestamp aslinya.
   - Seluruh akun historis ditautkan ke `/tenants/LEA-0001/members/{uid}` dan `/users/{uid}/memberships/LEA-0001`.
   - Koleksi lama tetap utuh sebagai arsip cadangan.
