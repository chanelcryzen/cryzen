import React from 'react';
import './landing.css';

const features = [
  ['◌', 'Chat pribadi & grup', 'Obrolan satu-satu atau grup dengan banyak teman. Balas pesan, tandai penting, dan lihat status baca dengan jelas.'],
  ['▤', 'Kirim dokumen & berkas', 'Bagikan foto, video, dan dokumen tanpa ribet. Pratinjau langsung di layar sebelum kamu kirim.'],
  ['⌕', 'Cari pesan dengan cepat', 'Temukan pesan, file, atau kontak lama hanya dengan mengetik beberapa huruf. Tidak perlu scroll berjam-jam.'],
  ['☎', 'Telepon suara & video', 'Hubungi teman langsung dengan panggilan suara atau video. Panggilan pribadi dan grup.']
];

export default function LandingPage({ onLogin, onRegister }) {
  return <div className="cryzen-site">
    <nav className="cz-nav"><a className="cz-wordmark" href="#top">Cryzen</a><div><a href="#fitur">Fitur</a><a href="#cara-kerja">Cara Kerja</a><button onClick={onLogin}>Masuk</button></div></nav>
    <main id="top">
      <section className="cz-hero">
        <div className="cz-hero-inner">
          <div className="cz-hero-copy">
            <span className="cz-pill"><i/> Pesan terenkripsi, selalu tersambung</span>
            <h1>Ngobrol lebih<br/><em>dekat</em>, di mana<br/>pun kamu<br/>berada.</h1>
            <p>Cryzen menghadirkan chat pribadi dan grup yang cepat, aman, dan ringan. Kirim pesan, foto, dan dokumen dalam sekejap, langsung dari browser kamu.</p>
            <div className="cz-search"><span>⌕</span><input aria-label="Cari percakapan atau pesan" placeholder="Cari percakapan atau pesan" onFocus={onLogin}/></div>
            <div className="cz-actions"><button onClick={onRegister}>▣ &nbsp; Mulai Chat Sekarang</button><a href="#cara-kerja">Lihat Cara Kerja</a></div>
          </div>
          <div className="cz-hero-art" aria-label="Ilustrasi aplikasi Cryzen">
            <div className="cz-phone"><div className="cz-dragon">◢<b>ϟ</b>◣</div><strong>Cryzen</strong><div className="cz-fake-search">⌕</div><div className="cz-phone-icons"><span>●</span><span>Or</span><span>▤</span></div></div>
          </div>
        </div>
      </section>
      <section className="cz-features" id="fitur"><div className="cz-wrap"><small>FITUR UTAMA</small><h2>Semua yang kamu<br/>butuhkan untuk tetap<br/>terhubung.</h2><div className="cz-feature-grid">{features.map(([icon,title,desc])=><article className="cz-feature" key={title}><span>{icon}</span><h3>{title}</h3><p>{desc}</p></article>)}</div></div></section>
      <section className="cz-how" id="cara-kerja"><div className="cz-wrap cz-how-grid"><div><small>CARA KERJA</small><h2>Dari daftar sampai<br/><em>ngobrol</em>, tiga langkah.</h2><p>Tidak perlu instalasi. Setelah akunmu disetujui, semua percakapan langsung bisa kamu pakai dari browser.</p><aside>Catatan: akun baru harus disetujui admin sebelum bisa mengirim pesan. Jika permintaan ditolak, kamu akan diberi tahu di halaman masuk.</aside></div><div className="cz-steps"><article><b>1</b><div><h3>Daftar atau masuk</h3><p>Buat akun baru atau masuk dengan akun yang sudah ada.</p></div></article><article><b>2</b><div><h3>Tunggu persetujuan admin</h3><p>Permintaanmu diperiksa admin, biasanya dalam waktu sekitar 1 jam. Setelah diterima, kamu akan mendapatkan nomor telepon sebagai nomor seri pengguna.</p></div></article><article><b>3</b><div><h3>Chat dengan komunitas</h3><p>Setelah disetujui, kamu bisa langsung ngobrol bersama komunitas Cryzen, atau menelepon dengan suara dan video.</p></div></article></div></div>
      <div className="cz-wrap"><div className="cz-cta"><div><h2>Siap ngobrol dengan Cryzen?</h2><p>Gratis untuk dicoba. Tanpa iklan di dalam percakapan.</p></div><button onClick={onRegister}>Daftar Gratis</button></div></div></section>
    </main>
    <footer className="cz-footer"><span>Tentang　 Privasi　 Syarat & Ketentuan　 Bantuan</span><span>© 2026 Cryzen</span></footer>
  </div>;
}
