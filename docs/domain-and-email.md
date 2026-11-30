# Власний домен і пошта

Домен проєкту — `unipars.org`.

| Адреса | Що там | Де налаштовується |
|---|---|---|
| `unipars.org` (+ `www`) | Сайт (frontend) | Railway → сервіс frontend |
| `api.unipars.org` | Backend | Railway → сервіс backend |
| `noreply@unipars.org` | Листи підтвердження й відновлення пароля | Resend → Supabase SMTP |
| `hello@` / `support@unipars.org` | Вхідна пошта, пересилається на ваш Gmail | Cloudflare Email Routing |

## 1. Домен і DNS

Реєстратор — Dynadot, DNS — Cloudflare (`georgia.ns.cloudflare.com`, `james.ns.cloudflare.com`).

- DNSSEC у Dynadot вимкнений; вмикати лише через Cloudflare.
- У Dynadot увімкніть автопродовження, 2FA і Domain Lock.
- Записи Railway — **DNS only**. Якщо вмикати проксі, режим SSL у Cloudflare — **Full** (так радить Railway).
- `www`: запис `A 192.0.2.1` (Proxied) і Redirect Rule 301 `http*://www.unipars.org/*` → `https://unipars.org/${2}`.

## 2. Підключити домен до Railway

**Frontend:**
1. Railway → **frontend → Settings → Networking → Custom Domain** → `unipars.org`.
2. Railway покаже два записи:
   - **CNAME** — ціль на кшталт `xxxx.up.railway.app`;
   - **TXT** — для підтвердження.
3. Внесіть їх у Cloudflare → **DNS → Records**:
   - `CNAME  @  →  xxxx.up.railway.app` (**DNS only**);
   - TXT-запис — точно як показав Railway.
4. `www` у Railway не додаємо: його перенаправляє Cloudflare (розділ 1).

**Backend:**
1. Railway → **backend → Custom Domain** → `api.unipars.org`.
2. У Cloudflare: `CNAME api → yyyy.up.railway.app` + TXT.

Коли статус у Railway стане зеленим (зазвичай за 5–30 хвилин), оновіть змінні.

**Backend → Variables:**
```
CORS_ORIGINS=https://unipars.org,https://unipars-frontend-production.up.railway.app
FRONTEND_URL=https://unipars.org
PUBLIC_API_URL=https://api.unipars.org
```

**Frontend → Variables** (після зміни — Redeploy):
```
VITE_API_URL=https://api.unipars.org
```

**Supabase → Authentication → URL Configuration:**
- Site URL: `https://unipars.org`
- Redirect URLs: `https://unipars.org` і `https://unipars.org/**` (потрібні обидва: сайт просить повернення саме на адресу без шляху)

Старі адреси `*.up.railway.app` можна залишити як запасні. Якщо хочете, щоб вони працювали, додайте їх у `CORS_ORIGINS` і Redirect URLs.

## 3. Пошта для листів: Resend

Чому не особистий Gmail: ліміти, листи потрапляють у спам, Google може заблокувати акаунт за масову розсилку. До того ж користувачі бачать адресу приватної особи, а не продукту.

1. Зареєструйтесь на resend.com. Безкоштовний тариф: 3000 листів на місяць, 100 на день.
2. **Domains → Add Domain** → `unipars.org`, регіон **eu-west-1 (Ireland)**, найближчий до користувачів.
3. Resend покаже DNS-записи:
   - **TXT `resend._domainkey`** — DKIM, цифровий підпис листів;
   - **MX `send`** і **TXT `send`** — SPF для адреси повернень (bounce).

   Внесіть їх у Cloudflare точно як показано. Для MX і TXT проксі не застосовується.
4. Додайте DMARC. Без нього Gmail і Yahoo гірше довіряють листам:
   ```
   TXT  _dmarc  "v=DMARC1; p=none; adkim=r; aspf=r; rua=mailto:dmarc@unipars.org"
   ```
5. Натисніть **Verify DNS Records** і дочекайтеся статусу **Verified**.
6. **API Keys → Create API Key**: назва `supabase-auth`, доступ **Sending access**, домен `unipars.org`. Скопіюйте ключ одразу, Resend покаже його лише один раз.

## 4. Підключити Resend до Supabase

Supabase → **Authentication → Emails → SMTP Settings** (або кнопка **Set up SMTP**):

| Поле | Значення |
|---|---|
| Enable custom SMTP | увімкнено |
| Sender email | `noreply@unipars.org` |
| Sender name | `UniPars` |
| Host | `smtp.resend.com` |
| Port | `465` |
| Username | `resend` |
| Password | API-ключ із кроку 3.6 |

Потім:
- **Authentication → Rate Limits → Emails sent per hour**: поставте 100. Після підключення SMTP Supabase ставить лише 30.
- **Authentication → Emails → Templates**: тепер поля доступні для редагування. Вставте шаблони:
  - **Confirm signup** ← `supabase/templates/confirmation.html`, тема `Код підтвердження UniPars`;
  - **Reset password** ← `supabase/templates/recovery.html`, тема `Код для зміни пароля UniPars`.
- Решта налаштувань входу (код у листі, вимоги до пароля, Google): [auth.md](auth.md).

## 5. Вхідна пошта: Cloudflare Email Routing

Щоб на `hello@unipars.org` та `support@unipars.org` можна було писати, а листи надходили на ваш Gmail:

1. Cloudflare → **Email → Email Routing → Get started**. Cloudflare сам додасть потрібні MX- і SPF-записи для кореневого домену. Вони не конфліктують із записами Resend, бо ті на піддомені `send`.
2. **Routing rules**:
   - `hello@` → ваш Gmail;
   - `support@` → ваш Gmail;
   - `dmarc@` → ваш Gmail (сюди приходитимуть звіти DMARC).
3. Підтвердіть Gmail за листом від Cloudflare.

## 6. Перевірка

- `https://unipars.org` відкриває сайт, `https://api.unipars.org/api/health?deep=1` повертає `"ok":true`.
- Реєстрація з новою поштою: лист приходить від **UniPars <noreply@unipars.org>**, у фірмовому дизайні, у вкладку «Вхідні», а не в спам.
- Перевірте репутацію відправлення на mail-tester.com. Ціль — 9/10 або вище.
- Лист на `support@unipars.org` доходить у ваш Gmail.
