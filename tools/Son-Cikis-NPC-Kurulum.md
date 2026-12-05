# Son Çıkış: yerel NPC sohbeti

1. Windows'ta Ollama'yı aç. Yardımcı varsayılan olarak bilgisayarındaki `qwen3.5:9b` modelini kullanır. `ollama list` ile bak. Modelin farklıysa `Son-Cikis-NPC-Baslat.bat --model model-adi` çalıştır.
2. Aynı klasördeki `Son-Cikis-NPC-Baslat.bat` dosyasını çalıştır ve bağlantı kodunu kopyala. İlk kurulumda Python 3.11 ve ses bileşenleri, ilk sesli yanıtta yaklaşık 84 MB Enpe ses modeli gerekir. Ses modeli yalnızca bir kez indirilir. Ollama modeli ayrıca zaten kurulu olmalıdır.
3. Bu özelliğin olduğu Son Çıkış sürümünde **Ayarlar → Yerel NPC yapay zekâsı** kısmına kodu yapıştır ve **Bağla**. Tarayıcı yerel ağ izni isterse yalnızca bu oyunun ve kendi yardımcının bağlantısı için izin ver. Bir karaktere yaklaş, **B** veya **KONUŞ**'u aç ve mikrofon düğmesine bir kez dokun. Cümle bitince dinleme sona erer. İstersen yaz.
4. Birkaç cümle boyunca sohbet edebilirsin. Görev için işe alınmış pompacıya “Bu pompadaki müşteriye bakar mısın?” de; miktarı söylediğinde “Evet” de. Önce ayarlardan **Pompacılar yeni müşteriler için talimat beklesin** seçeneğini açarsan, başlangıçta kendi kendilerine sipariş almazlar. Kasiyer meşgul değilken “Mola ver” deyip onaylayabilirsin.

Yerel yapay zekâ bilgisayarda çalışır; bu sürüm telefonlara bir AI sunucusu açmaz. Oda misafirleri kendi bilgisayarlarında sohbet edebilir, oyun görevini başlatma yetkisi oda sahibindedir. İstek sadece görevli pompacının kendi pompasındaki müşteri aracını kapsar. Satın alma, işten çıkarma, siparişteki litreyi değiştirme veya başka araca geçme yoktur. Sohbetten çıkan cümleler odadaki diğer oyunculara yollanmaz; normal oyun olayları kendi senkronizasyonuyla devam eder.

Metin yalnızca tarayıcı ve bu bilgisayardaki yardımcı/Ollama arasında geçer, kaydedilmez. Tarayıcının mikrofon tanıma servisi kendi sağlayıcısına ses gönderebilir; bunu istemiyorsan yaz. Bağlantı kodu geçicidir. Yardımcıyı kapatınca bağlantı biter. **NPC konuşma sesi** ayarı AI sesini de susturur.

**Ses:** [Enpe AI TTS v1 Turbo6](https://huggingface.co/Enpeai/enpe-ai-tts) Apache-2.0; Antalia Voice Corpus ve Alania TR 250h CC BY 4.0 alt kümesi, Charactr Vocos (MIT), normalizer-tr (Apache-2.0). NPC sesleri sentetiktir.
