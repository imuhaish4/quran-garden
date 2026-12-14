# محركات التسميع: كيف تستبدل المحرك أو تضيف محركًا

التطبيق يفصل بين ثلاث طبقات، فتغيير المحرك لا يمس الحديقة ولا قواعد الجلسة:

```
الصوت ──▶ المحرك (src/engines/*)        يحوّل التلاوة إلى أحكام على الكلمات
          │  اختياريًا: TranscriptTracker  يطابق نصًا مسموعًا بنص المصحف كلمة كلمة
          ▼
       SessionController (src/core/session.ts)   قواعد السقيا: الورقة الصفراء، إعادة الآية، التلميح، المهلة
          ▼
       الحديقة (src/core/garden.ts)              حالة كل آية، الذبول، الزهرة، الثمار، البذور
```

## العقد

كل محرك كائن يطبق `RecitationEngine` في `src/engines/types.ts`:

| الحقل | معناه |
|---|---|
| `info.granularity` | `"word"` ينمو الغصن كلمة كلمة، `"ayah"` آيةً آية |
| `info.verifies` | هل حكمه تحقق؟ (التقييم الذاتي لا) — يحدد حالة الآية والبذور |
| `info.records` | هل تُحفظ النتائج؟ (المحاكاة لا) |
| `info.settings` | حقول تظهر تلقائيًا في الإعدادات (رابط خادم، مفتاح...) |
| `checkAvailability(settings)` | يعيد `{ok:true}` أو سببًا يظهر للمستخدم |
| `createSession(ctx)` | يعيد جلسة: `start / pause / resume / stop / setCursor` وأزرارًا اختيارية |

المحرك يُطلق أحداثًا عبر `ctx.emit`:

```ts
ctx.emit({ kind: "word", ayah: 0, word: 3, verdict: "correct" }); // أو "wrong" أو "uncertain"
ctx.emit({ kind: "ayah", ayah: 0, verdict: "correct" });           // لمحركات الآية الكاملة
ctx.emit({ kind: "status", status: "listening" });
```

`ayah` فهرس الآية داخل الجلسة (`ctx.ayat`)، و`word` فهرس الكلمة داخل الآية.
عند `wrong` تستدعي الجلسة `setCursor({ayah, word: 0})`: تجاهل ما سُمع قبلها.

## طريقتان لكتابة محرك

**أ) نموذجك يكتب نصًا** (Whisper، إملاء المتصفح، خادم): مرّر النص إلى `TranscriptTracker`
وهو يتولى المطابقة (التشكيل، الألفات المحذوفة في الرسم العثماني، يا أيها/يٰٓأيها، الاستعاذة، الحروف المقطعة):

```ts
const tracker = new TranscriptTracker(ctx.ayat, ctx.emit);
recognizer.onPartial = (t) => tracker.pushPartial(t);
recognizer.onFinal = (t) => tracker.pushFinal(t);
// وفي setCursor: tracker.setCursor(c)
```

**ب) نموذجك يطابق بنفسه** (مثل ReciteQuran أو نموذج فونيمات): أطلق أحداث `word` مباشرة.
`demo.ts` مثال على ذلك.

## الخطوات

1. انسخ `src/engines/_template.ts` إلى ملف جديد.
2. أكمل `checkAvailability` و`createSession`.
3. أضفه إلى `ENGINES` في `src/engines/registry.ts`.

يظهر بعدها في شاشة الجلسة والإعدادات تلقائيًا.

## المحركات الحالية

| المحرك | الملف | يعمل أين | ملاحظات |
|---|---|---|---|
| إملاء Claude | `dictation.ts` | داخل صفحة Claude (Chromium وتطبيق سطح المكتب) | تعرف عام + المطابقة كلمة كلمة |
| التعرف الصوتي في المتصفح | `webspeech.ts` | عند استضافة الموقع بنفسك (Chrome/Edge/Safari) | Web Speech API بالعربية |
| خادم خاص | `http.ts` | عند الاستضافة الذاتية | يرسل WAV 16kHz ويتوقع `{"text": "..."}` |
| التقييم الذاتي | `manual.ts` | في كل مكان | المسار اليدوي المؤقت (المرحلة الثانية) |
| محاكاة | `demo.ts` | في كل مكان | لتجربة الواجهة؛ لا تُحفظ نتائجه |

## مرشحون من مجتمع إتقان

- **QuranLab Zipformer v3.1** عبر sherpa-onnx (WebAssembly): بث حي على الجهاز، ~70MB. مكانه محرك بالطريقة (أ).
- **ReciteQuran**: محاذاة فونيمية وأحداث لكل كلمة؛ رخصته تشترط أن يبقى التطبيق مجانيًا بلا إعلانات ولا اشتراكات.
- **المعلّم القرآني (quran-muaalem)**: تحليل التجويد على مستوى الفونيم، على خادم؛ مكانه `http.ts` أو محرك خاص لشاشة مراجعة المواضع.
- **Tilawi quran-asr**: FastConformer CTC بـ TypeScript و onnxruntime-web.
