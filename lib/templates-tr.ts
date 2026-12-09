// Turkish versions of the built-in document templates.
//
// Same structure and formatting as the English templates in ./templates.ts
// (same tags, inline styles, colours and table shapes); only the text and the
// placeholders are localised. Keyed by template id.

/** Shared accent used for headings and rules across the templates. */
const ACCENT = "#1f4e79";
const MUTED = "#5b6b7c";

export const TURKISH_TEMPLATES: Record<string, { name: string; description: string; html: string }> = {
  "business-letter": {
    name: "İş Mektubu",
    description: "Gönderen bilgisi, tarih ve kapanış içeren resmi mektup",
    html: `
      <p><span style="font-size:14pt"><strong>[Adınız Soyadınız]</strong></span></p>
      <p><span style="font-size:10pt;color:${MUTED}">[Mahalle, Cadde, No]<br/>[Posta Kodu İlçe / İl]<br/>[e-posta@ornek.com] · [+90 5xx xxx xx xx]</span></p>
      <hr/>
      <p style="text-align:right">[Gün Ay YYYY]</p>
      <p><strong>[Alıcının Adı Soyadı]</strong><br/>[Unvan]<br/>[Şirket]<br/>[Adres]</p>
      <p>Sayın [Ad Soyad],</p>
      <p>Bu mektubu [amacı tek cümleyle belirtin: bir başvuru, talep, şikâyet ya da takip] konusunda yazıyorum. [Okuyanın mektubun kendisi için neden önemli olduğunu hemen anlaması için bir cümlelik bağlam ekleyin.]</p>
      <p>[İkinci paragraf: ayrıntılar. Tarihleri, isimleri, tutarları veya referans numaralarını yazın. Mektubun kolay okunması için her paragrafı tek bir konuya ayırın.]</p>
      <p>[Üçüncü paragraf: bundan sonra ne olmasını istediğinizi ve hangi tarihe kadar olmasını istediğinizi açıkça belirtin.]</p>
      <p>Vakit ayırdığınız ve gösterdiğiniz ilgi için teşekkür eder, yanıtınızı beklerim.</p>
      <p>Saygılarımla,</p>
      <p><br/></p>
      <p><strong>[Adınız Soyadınız]</strong><br/><span style="font-size:10pt;color:${MUTED}">[Unvan]</span></p>
    `,
  },
  "cover-letter": {
    name: "Ön Yazı",
    description: "Özgeçmişinize eşlik eden iş başvuru mektubu",
    html: `
      <p style="text-align:center"><span style="font-size:20pt;color:${ACCENT}"><strong>[Adınız Soyadınız]</strong></span></p>
      <p style="text-align:center"><span style="font-size:10pt;color:${MUTED}">[İl, Ülke] · [e-posta@ornek.com] · [+90 5xx xxx xx xx] · [linkedin.com/in/kullanici-adiniz]</span></p>
      <hr/>
      <p style="text-align:right">[Gün Ay YYYY]</p>
      <p><strong>[İK Yetkilisinin Adı Soyadı]</strong><br/>[Şirket]</p>
      <p>Sayın [İK Yetkilisinin Adı Soyadı],</p>
      <p>[Şirket] bünyesindeki <strong>[Pozisyon Adı]</strong> pozisyonu için başvuruyorum. [Bu şirketi ve bu pozisyonu neden özellikle seçtiğinizi tek cümleyle anlatın; çalışmalarında takdir ettiğiniz somut bir noktaya değinin.]</p>
      <p>[Şirket] bünyesindeki mevcut görevimde [en ilgili başarınızı, varsa bir rakamla anlatın: "sayfa yüklenme süresini %40 kısalttım", "performansı iyileştirdim" ifadesinden çok daha etkilidir]. [İkinci bir cümleyle bu başarıyı iş ilanında istenenlerle ilişkilendirin.]</p>
      <p>Teknik uyumun ötesinde, [bir ekibe ne kattığınızı yazın: başkalarıyla nasıl çalıştığınızı, insanların size hangi konuda danıştığını]. [Bu paragrafı, onlara hangi sorunu çözmede yardımcı olmak istediğinizi belirterek bitirin.]</p>
      <p>[Ekip veya ürün adı] için nasıl katkı sağlayabileceğimi görüşmek isterim. Ayırdığınız vakit için teşekkür ederim.</p>
      <p>Saygılarımla,</p>
      <p><strong>[Adınız Soyadınız]</strong></p>
    `,
  },
  resume: {
    name: "Özgeçmiş / CV",
    description: "Deneyim ve becerileri içeren sade, tek sayfalık özgeçmiş",
    html: `
      <p style="text-align:center"><span style="font-size:22pt;color:${ACCENT}"><strong>[ADINIZ SOYADINIZ]</strong></span></p>
      <p style="text-align:center"><span style="font-size:11pt;color:${MUTED}">[Hedeflediğiniz Pozisyon]</span></p>
      <p style="text-align:center"><span style="font-size:10pt">[İl] · [e-posta@ornek.com] · [+90 5xx xxx xx xx] · [portfolyo.com]</span></p>
      <hr/>
      <h2><span style="color:${ACCENT}">Özet</span></h2>
      <p>[İki üç cümle: deneyim yılınız, en iyi bildiğiniz alanlar ve aradığınız görev türü. En son yazın; geri kalanı doldurduktan sonra daha kolay olur.]</p>
      <h2><span style="color:${ACCENT}">Deneyim</span></h2>
      <p><strong>[Pozisyon]</strong> — [Şirket], [İl]<br/><span style="font-size:10pt;color:${MUTED}">[Ay YYYY] – [Ay YYYY]</span></p>
      <ul>
        <li>[Ölçülebilir sonucu olan bir başarı; siz orada olduğunuz için ne değişti.]</li>
        <li>[Baştan sona sahiplendiğiniz bir proje ve ortaya çıkardığı sonuç.]</li>
        <li>[Devreye aldığınız ya da iyileştirdiğiniz bir araç, sistem veya süreç.]</li>
      </ul>
      <p><strong>[Pozisyon]</strong> — [Şirket], [İl]<br/><span style="font-size:10pt;color:${MUTED}">[Ay YYYY] – [Ay YYYY]</span></p>
      <ul>
        <li>[Ölçülebilir sonucu olan bir başarı.]</li>
        <li>[Kapsamı gösteren bir sorumluluk: ekip büyüklüğü, bütçe veya kullanıcı sayısı.]</li>
      </ul>
      <h2><span style="color:${ACCENT}">Eğitim</span></h2>
      <p><strong>[Bölüm / Derece]</strong> — [Üniversite], [İl]<br/><span style="font-size:10pt;color:${MUTED}">[Yıl]</span></p>
      <h2><span style="color:${ACCENT}">Beceriler</span></h2>
      <ul>
        <li><strong>Teknik:</strong> [araçlar, diller, platformlar]</li>
        <li><strong>Diller:</strong> [Türkçe (ana dil), İngilizce (ileri düzey)]</li>
      </ul>
    `,
  },
  "meeting-notes": {
    name: "Toplantı Notları",
    description: "Gündem, kararlar ve sorumluları belli eylem maddeleri",
    html: `
      <h1><span style="color:${ACCENT}">[Toplantı Başlığı]</span></h1>
      <table>
        <tbody>
          <tr><th>Tarih</th><td>[Gün Ay YYYY · SS:DD]</td></tr>
          <tr><th>Katılımcılar</th><td>[İsimler]</td></tr>
          <tr><th>Yer</th><td>[Oda veya görüntülü görüşme bağlantısı]</td></tr>
          <tr><th>Not tutan</th><td>[Ad Soyad]</td></tr>
        </tbody>
      </table>
      <h2>Gündem</h2>
      <ol>
        <li>[Birinci konu] — [sorumlu], [dakika]</li>
        <li>[İkinci konu] — [sorumlu], [dakika]</li>
        <li>[Üçüncü konu] — [sorumlu], [dakika]</li>
      </ol>
      <h2>Görüşmeler</h2>
      <p><strong>[Birinci konu]</strong><br/>[Neler söylendi, hangi seçenekler değerlendirildi ve hangi çekinceler dile getirildi.]</p>
      <p><strong>[İkinci konu]</strong><br/>[Ana noktalar ve açık sorular.]</p>
      <h2>Kararlar</h2>
      <ul>
        <li>[Alınan karar] — karar veren: [ad]</li>
        <li>[Alınan karar] — karar veren: [ad]</li>
      </ul>
      <h2>Eylem Maddeleri</h2>
      <table>
        <tbody>
          <tr><th>Görev</th><th>Sorumlu</th><th>Son tarih</th></tr>
          <tr><td>[Yapılması gereken iş]</td><td>[Ad Soyad]</td><td>[Tarih]</td></tr>
          <tr><td>[Yapılması gereken iş]</td><td>[Ad Soyad]</td><td>[Tarih]</td></tr>
        </tbody>
      </table>
      <h2>Sonraki Toplantı</h2>
      <p>[Tarih ve saat] — [devredilen konular]</p>
    `,
  },
  invoice: {
    name: "Fatura",
    description: "Kalem kalem tablo ve toplamlar içeren fatura belgesi",
    html: `
      <p><span style="font-size:28pt;color:${ACCENT}"><strong>FATURA</strong></span></p>
      <hr/>
      <table>
        <tbody>
          <tr>
            <td><strong>[İşletme Adınız]</strong><br/><span style="font-size:10pt;color:${MUTED}">[Adres]<br/>[Posta Kodu İlçe / İl]<br/>[e-posta@ornek.com]<br/>[Vergi Dairesi / Vergi No]</span></td>
            <td><strong>Fatura edilen</strong><br/><span style="font-size:10pt;color:${MUTED}">[Müşteri Adı]<br/>[Şirket]<br/>[Adres]<br/>[e-posta@ornek.com]</span></td>
          </tr>
        </tbody>
      </table>
      <table>
        <tbody>
          <tr><th>Fatura No</th><th>Düzenleme tarihi</th><th>Vade tarihi</th><th>Ödeme koşulu</th></tr>
          <tr><td>[FTR-001]</td><td>[GG.AA.YYYY]</td><td>[GG.AA.YYYY]</td><td>[30 gün vadeli]</td></tr>
        </tbody>
      </table>
      <h2>Kalemler</h2>
      <table>
        <tbody>
          <tr><th>Açıklama</th><th>Adet</th><th>Birim fiyat</th><th>Tutar</th></tr>
          <tr><td>[Hizmet veya ürün]</td><td>1</td><td>[0,00 ₺]</td><td>[0,00 ₺]</td></tr>
          <tr><td>[Hizmet veya ürün]</td><td>1</td><td>[0,00 ₺]</td><td>[0,00 ₺]</td></tr>
          <tr><td>[Hizmet veya ürün]</td><td>1</td><td>[0,00 ₺]</td><td>[0,00 ₺]</td></tr>
          <tr><td></td><td></td><td>Ara toplam</td><td>[0,00 ₺]</td></tr>
          <tr><td></td><td></td><td>KDV [%20]</td><td>[0,00 ₺]</td></tr>
          <tr><td></td><td></td><td><strong>Ödenecek toplam</strong></td><td><strong>[0,00 ₺]</strong></td></tr>
        </tbody>
      </table>
      <h2>Ödeme</h2>
      <p><span style="font-size:10pt">[Banka adı] · IBAN [TR00 0000 0000 0000 0000 0000 00] · [Ödeme bağlantısı]<br/>Lütfen ödeme açıklamasına [FTR-001] fatura numarasını yazın.</span></p>
      <p><span style="font-size:10pt;color:${MUTED}">Bizi tercih ettiğiniz için teşekkür ederiz.</span></p>
    `,
  },
  report: {
    name: "Rapor / Makale",
    description: "Bulgular ve sonuç bölümü olan yapılandırılmış rapor",
    html: `
      <p style="text-align:center"><span style="font-size:24pt;color:${ACCENT}"><strong>[Rapor Başlığı]</strong></span></p>
      <p style="text-align:center"><span style="font-size:11pt;color:${MUTED}">[Alt başlık veya tek cümlelik özet]</span></p>
      <p style="text-align:center"><span style="font-size:10pt">[Yazar] · [Gün Ay YYYY]</span></p>
      <hr/>
      <h2><span style="color:${ACCENT}">Yönetici Özeti</span></h2>
      <p>[Meşgul bir okuyucunun tek başına kullanabileceği üç dört cümle: neye baktınız, ne buldunuz ve ne öneriyorsunuz.]</p>
      <h2><span style="color:${ACCENT}">1. Giriş</span></h2>
      <p>[Soruyu veya sorunu, neden önemli olduğunu ve bu raporun neleri kapsadığını belirtin. Bilerek kapsam dışında bıraktığınız konuları yazın.]</p>
      <h2><span style="color:${ACCENT}">2. Arka Plan</span></h2>
      <p>[Bulguların anlaşılması için okuyucunun bilmesi gereken bağlam: geçmiş, önceki çalışmalar veya bugün işlerin nasıl yürüdüğü.]</p>
      <h2><span style="color:${ACCENT}">3. Yöntem</span></h2>
      <p>[Kanıtları nasıl topladınız: kaynaklar, örneklem büyüklüğü, tarihler, araçlar. Başka biri tekrarlayabilecek kadar ayrıntı verin.]</p>
      <h2><span style="color:${ACCENT}">4. Bulgular</span></h2>
      <p>[En önemli bulguyla başlayın. Sayıları karşılaştırırken tablo kullanın.]</p>
      <table>
        <tbody>
          <tr><th>Ölçüt</th><th>Önce</th><th>Sonra</th><th>Değişim</th></tr>
          <tr><td>[Ölçüt]</td><td>[0]</td><td>[0]</td><td>[+%0]</td></tr>
          <tr><td>[Ölçüt]</td><td>[0]</td><td>[0]</td><td>[+%0]</td></tr>
        </tbody>
      </table>
      <h2><span style="color:${ACCENT}">5. Sonuç ve Öneriler</span></h2>
      <ol>
        <li>[Öneri] — [kim harekete geçmeli ve ne zamana kadar]</li>
        <li>[Öneri] — [kim harekete geçmeli ve ne zamana kadar]</li>
      </ol>
      <blockquote>[Okuyucunun hatırlamasını istediğiniz tek cümle.]</blockquote>
      <h2><span style="color:${ACCENT}">Kaynakça</span></h2>
      <p><span style="font-size:10pt">[Yazar, Başlık, Yayıncı, Yıl.]<br/>[Yazar, Başlık, Yayıncı, Yıl.]</span></p>
    `,
  },
  "project-plan": {
    name: "Proje Planı",
    description: "Kapsam, kilometre taşları, sorumlular ve riskler",
    html: `
      <h1><span style="color:${ACCENT}">[Proje Adı]</span></h1>
      <p><span style="font-size:10pt;color:${MUTED}">Sorumlu: [Ad Soyad] · Güncelleme: [Gün Ay YYYY] · Durum: [Planlandığı gibi]</span></p>
      <hr/>
      <h2>Hedef</h2>
      <p>[Proje bittiğinde neyin doğru olacağını anlatan tek bir cümle. Tartışılabilir değil, kontrol edilebilir bir şey olsun.]</p>
      <h2>Kapsam</h2>
      <p><strong>Kapsam içi</strong></p>
      <ul>
        <li>[Bu projenin teslim edeceği çıktı]</li>
        <li>[Bu projenin teslim edeceği çıktı]</li>
      </ul>
      <p><strong>Kapsam dışı</strong></p>
      <ul>
        <li>[Bu projenin bilerek kapsamadığı konu]</li>
      </ul>
      <h2>Kilometre Taşları</h2>
      <table>
        <tbody>
          <tr><th>Kilometre taşı</th><th>Sorumlu</th><th>Hedef tarih</th><th>Durum</th></tr>
          <tr><td>[Başlangıç toplantısı]</td><td>[Ad Soyad]</td><td>[Tarih]</td><td>[Tamamlandı]</td></tr>
          <tr><td>[İlk teslimat]</td><td>[Ad Soyad]</td><td>[Tarih]</td><td>[Devam ediyor]</td></tr>
          <tr><td>[Yayına alma]</td><td>[Ad Soyad]</td><td>[Tarih]</td><td>[Başlamadı]</td></tr>
        </tbody>
      </table>
      <h2>Riskler</h2>
      <table>
        <tbody>
          <tr><th>Risk</th><th>Etki</th><th>Önlem</th></tr>
          <tr><td>[Ters gidebilecek durum]</td><td>[Yüksek / Orta / Düşük]</td><td>[Bu konuda ne yapacağız]</td></tr>
          <tr><td>[Ters gidebilecek durum]</td><td>[Yüksek / Orta / Düşük]</td><td>[Bu konuda ne yapacağız]</td></tr>
        </tbody>
      </table>
      <h2>Açık Sorular</h2>
      <ul>
        <li>[Soru] — [ad] tarafından [tarih] tarihine kadar yanıtlanmalı</li>
      </ul>
    `,
  },
  "todo-list": {
    name: "Yapılacaklar Listesi",
    description: "Önceliğe göre gruplanmış haftalık görev listesi",
    html: `
      <h1><span style="color:${ACCENT}">Yapılacaklar Listesi</span></h1>
      <p><span style="font-size:10pt;color:${MUTED}">Hafta: [Gün Ay YYYY]</span></p>
      <hr/>
      <h2>Bugün</h2>
      <ul>
        <li>[Bugün en önemli olan tek iş]</li>
        <li>[İkinci görev]</li>
        <li>[Üçüncü görev]</li>
      </ul>
      <h2>Bu Hafta</h2>
      <ul>
        <li>[Görev] — son gün: [gün]</li>
        <li>[Görev] — son gün: [gün]</li>
        <li>[Görev] — son gün: [gün]</li>
      </ul>
      <h2>Beklenenler</h2>
      <ul>
        <li>[Neyin tıkandığı] — [ad] kişisinden, [tarih] tarihinde istendi</li>
      </ul>
      <h2>Sonraya / Belki Bir Gün</h2>
      <ul>
        <li>[Tekrar bakmaya değer fikir]</li>
        <li>[Tekrar bakmaya değer fikir]</li>
      </ul>
      <hr/>
      <p><span style="font-size:10pt;color:${MUTED}">Bu hafta tamamlananlar: [bitirdiklerinizi yazın; verimsiz geçtiğini düşündüğünüz günlerde işe yarar.]</span></p>
    `,
  },
  prd: {
    name: "PRD",
    description: "Ürün gereksinimleri, kullanıcı hikâyeleri, kapsam ve kabul ölçütleri",
    html: `
      <h1><span style="color:${ACCENT}">Ürün Gereksinimleri Belgesi</span></h1>
      <p><strong>Ürün / özellik:</strong> [Ad]<br/><strong>Sorumlu:</strong> [Ad Soyad] · <strong>Sürüm:</strong> [1.0]<br/><strong>Durum:</strong> [Taslak / İncelemede / Onaylandı] · <strong>Güncelleme:</strong> [Tarih]</p>
      <hr/>
      <h2>1. Sorun ve fırsat</h2><p>[Kullanıcı sorununu, arkasındaki kanıtları ve neden şimdi önemli olduğunu anlatın. Araştırma veya destek taleplerine bağlantı ekleyin.]</p>
      <h2>2. Hedefler ve başarı ölçütleri</h2><table><tbody><tr><th>Sonuç</th><th>Ölçüt ve mevcut durum</th><th>Hedef / gözden geçirme tarihi</th></tr><tr><td>[İstenen kullanıcı veya iş sonucu]</td><td>[Başarı bugün nasıl ölçülüyor]</td><td>[Hedef ve tarih]</td></tr></tbody></table>
      <h2>3. Kullanıcılar ve senaryolar</h2><p><strong>Birincil kullanıcılar:</strong> [Segmentler, roller ve ihtiyaçlar]</p><ul><li>[Kullanıcı] olarak, [fayda] sağlamak için [eylem] yapabilmek istiyorum.</li><li>[Hata ve toparlanma akışları dahil temel senaryo.]</li></ul>
      <h2>4. Kapsam</h2><p><strong>Kapsam içi:</strong> [Bu sürümde yer alan yetenekler]</p><p><strong>Kapsam dışı:</strong> [Açıkça hariç tutulanlar ve sonraki işler]</p>
      <h2>5. İşlevsel gereksinimler</h2><table><tbody><tr><th>No / öncelik</th><th>Gereksinim</th><th>Kabul ölçütleri</th></tr><tr><td>İG-01 · [Olmazsa olmaz / Olmalı / Olabilir]</td><td>[Kullanıcının göreceği davranış]</td><td>[Bağlam] durumunda, [eylem] yapıldığında, [gözlemlenebilir sonuç] oluşur.</td></tr><tr><td>İG-02 · [Öncelik]</td><td>[Uç durum veya hata davranışı]</td><td>[Test edilebilir geçti / kaldı ölçütleri]</td></tr></tbody></table>
      <h2>6. İşlevsel olmayan gereksinimler</h2><ul><li><strong>Performans:</strong> [Yanıt süresi hedefi, yük ve ölçüm yöntemi]</li><li><strong>Erişilebilirlik:</strong> [Klavye, ekran okuyucu ve görsel gereksinimler]</li><li><strong>Gizlilik ve güvenlik:</strong> [Toplanan veriler, erişim ve saklama süresi]</li><li><strong>Güvenilirlik:</strong> [Erişilebilirlik, kurtarma ve desteklenen ortamlar]</li></ul>
      <h2>7. Deneyim ve bağımlılıklar</h2><p>[Tasarımlara bağlantı verin; ana akışı, boş durumları, izinleri ve hataları anlatın.]</p><p><strong>Bağımlılıklar:</strong> [Ekipler, sistemler, entegrasyonlar ve sorumlular]</p>
      <h2>8. Riskler ve açık kararlar</h2><table><tbody><tr><th>Risk / soru</th><th>Etki / yanıt</th><th>Sorumlu / son tarih</th></tr><tr><td>[Risk veya karara bağlanmamış konu]</td><td>[Önlem veya seçenekler]</td><td>[Sorumlu ve tarih]</td></tr></tbody></table>
      <h2>9. Yayın ve doğrulama</h2><p>[Yayın aşamaları, geçiş, izleme, geri alma ölçütleri ve yayın sonrası değerlendirme.]</p>
      <h2>10. Onaylar ve değişiklik kaydı</h2><p><strong>İnceleyenler:</strong> [Ürün, tasarım, mühendislik ve ilgili paydaşlar]</p><table><tbody><tr><th>Tarih / sürüm</th><th>Değişiklik</th><th>Yazar / onaylayan</th></tr><tr><td>[Tarih / sürüm]</td><td>[Karar veya değişikliğin özeti]</td><td>[Ad Soyad]</td></tr></tbody></table>
    `,
  },
  "business-analysis": {
    name: "İş Analizi",
    description: "İş ihtiyaçları, MEVCUT / HEDEF süreçler, gereksinimler ve öneriler",
    html: `
      <h1><span style="color:${ACCENT}">İş Analizi</span></h1>
      <p><strong>Girişim:</strong> [Ad]<br/><strong>İş analisti:</strong> [Ad Soyad] · <strong>Sponsor:</strong> [Ad Soyad]<br/><strong>Sürüm:</strong> [1.0] · <strong>Tarih:</strong> [Tarih] · <strong>Durum:</strong> [Taslak / Onaylandı]</p>
      <hr/>
      <h2>1. Yönetici özeti</h2><p>[İş ihtiyacını, temel bulguları, önerilen seçeneği ve verilmesi gereken kararı özetleyin.]</p>
      <h2>2. Amaçlar ve kapsam</h2><p><strong>İş hedefleri:</strong> [Ölçülebilir sonuçlar ve stratejiyle uyum]</p><p><strong>Kapsam içi / kapsam dışı:</strong> [Kapsanan veya hariç tutulan süreçler, ekipler, lokasyonlar ve sistemler]</p>
      <h2>3. Paydaşlar</h2><table><tbody><tr><th>Paydaş / rol</th><th>İhtiyaç / sorumluluk</th><th>Katılım / onay</th></tr><tr><td>[Ad, ekip veya rol]</td><td>[Beklenti ve sahiplik]</td><td>[Danışma yöntemi ve yetki]</td></tr></tbody></table>
      <h2>4. Mevcut durum (MEVCUT)</h2><p>[Süreci, girdileri, çıktıları, sistemleri, devir teslimleri ve mevcut kontrolleri anlatın. Süreç haritalarına ve kanıtlara bağlantı verin.]</p><table><tbody><tr><th>Sorun / kök neden</th><th>Kanıt</th><th>İş etkisi</th></tr><tr><td>[Sorun ve altta yatan neden]</td><td>[Veri, gözlem veya görüşme]</td><td>[Maliyet, gecikme, risk veya müşteri etkisi]</td></tr></tbody></table>
      <h2>5. Gelecek durum (HEDEF) ve boşluk analizi</h2><p>[İstenen süreci ve rollerin, bilginin ve sistemlerin nasıl değişmesi gerektiğini anlatın.]</p><table><tbody><tr><th>Mevcut durum</th><th>Gereken gelecek durum</th><th>Boşluk / eylem</th></tr><tr><td>[Mevcut yetkinlik]</td><td>[Hedef yetkinlik]</td><td>[Değişiklik, bağımlılık ve sorumlu]</td></tr></tbody></table>
      <h2>6. Gereksinimler ve iş kuralları</h2><table><tbody><tr><th>No / tür</th><th>Gereksinim / kural</th><th>Öncelik / kaynak</th><th>Doğrulama</th></tr><tr><td>İŞ-01 · İş</td><td>[İş sonucu veya kuralı]</td><td>[Öncelik ve paydaş]</td><td>[Ölçüt veya onay koşulu]</td></tr><tr><td>İG-01 · İşlevsel</td><td>[Sistem veya süreç davranışı]</td><td>[Öncelik; bağlantılı İŞ-01]</td><td>[Kabul testi]</td></tr><tr><td>İOG-01 · Kalite</td><td>[Performans, güvenlik, erişilebilirlik veya güvenilirlik hedefi]</td><td>[Öncelik ve kaynak]</td><td>[Ölçüm yöntemi]</td></tr></tbody></table>
      <h2>7. Seçenekler ve öneri</h2><table><tbody><tr><th>Seçenek</th><th>Faydalar / maliyetler</th><th>Riskler / uygulanabilirlik</th></tr><tr><td>[Hiçbir şey yapmamak dahil seçenek]</td><td>[Sayısallaştırılmış faydalar, varsayımlar ve maliyetler]</td><td>[Uygulama kısıtları ve riskler]</td></tr></tbody></table><p><strong>Öneri:</strong> [Tercih edilen seçenek, gerekçesi ve verilen ödünler]</p>
      <h2>8. Varsayımlar, bağımlılıklar ve riskler</h2><p>[Doğrulanacak varsayımları, dış bağımlılıkları, uyumluluk konularını ve önlem sorumlularını listeleyin.]</p>
      <h2>9. Uygulama ve kabul</h2><p>[Aşamalar, sorumlular, değişim yönetimi, eğitim ve geçiş ihtiyaçları.]</p><p><strong>Kabul ve fayda değerlendirmesi:</strong> [Sonucu kimin, nasıl ve ne zaman doğrulayacağı]</p>
      <h2>10. Kararlar ve onay</h2><p><strong>Açık kararlar:</strong> [Soru, sorumlu ve son tarih]</p><p><strong>Onay:</strong> [Paydaş, karar, tarih ve koşullar]</p><p><strong>Kaynaklar ve sözlük:</strong> [Kaynak bağlantıları ve tanımlar]</p>
    `,
  },
};
