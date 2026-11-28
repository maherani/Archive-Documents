# Archive-Documents Constitution

## Core Principles

### I. Complete Architectural Independence / استقلال کامل معماری

**English**:
The software core and all custom components of Archive-Documents MUST be designed and implemented
independently from the ground up. The product MUST NOT be built upon, forked from, or dependent on
the core, internal architecture, or runtime components of any off-the-shelf archiving or document
management platform, whether open-source or commercial. Adoption of open standards, general
software engineering patterns, and independent general-purpose libraries or utilities is permitted,
strictly subject to Principle III.

- **Rationale**: Full architectural ownership eliminates inherited structural constraints, prevents
  upstream platform lock-in, and guarantees long-term control over domain evolution.

**فارسی**:
طراحی و پیاده‌سازی هسته و اجزای اختصاصی سامانه Archive-Documents باید از ابتدا و به‌صورت مستقل
انجام شود. محصول نباید بر پایه هسته، ساختار داخلی یا اجزای اجرایی یک سامانه آماده آرشیو یا مدیریت
اسناد، اعم از متن‌باز یا تجاری، بنا شود یا به آن وابسته باشد. استفاده از استانداردهای باز، الگوهای
عمومی مهندسی نرم‌افزار و کتابخانه‌ها و ابزارهای مستقل، با رعایت دقیق اصل سوم، مجاز است.

- **چرایی**: مالکیت کامل معماری مانع از تحمیل محدودیت‌های ساختاری و قفل‌شدگی به بسترهای بیرونی
  می‌شود و کنترل بلندمدت بر تکامل سامانه را تضمین می‌کند.

### II. System Isolation, Contract Boundaries & Data Lifecycle Integrity / ایزوله‌سازی، مرزهای قراردادی و یکپارچگی چرخه عمر داده

**English**:
Archive-Documents MUST remain logically isolated and independently operated across its software core, data, database, and runtime infrastructure. No external system is permitted direct access to internal
components, databases, or primary document storage.

- All communication with external systems MUST occur exclusively through formal, documented,
  versioned, and controlled contracts.
- Request-response interactions required for immediate operations MAY execute synchronously through
  those contracts; event exchange and heavy processing MUST execute exclusively asynchronously.
- Archive-Documents MUST deliver all core archiving capabilities independently even when
  disconnected from or operating without AI services.
- AI services MUST NOT directly access the archive database or primary storage; they MAY access
  information solely through controlled, authorized interfaces.
- System design MUST guarantee the integrity and authenticity of documents and metadata across
  their entire lifecycle and MUST support versioning, backup, recovery, retention, and controlled
  disposal mechanisms.
- **Rationale**: Strict isolation protects archival trustworthiness and operational continuity while
  enabling safe, decoupled integration with external and AI capabilities.

**فارسی**:
سامانه آرشیو از نظر هسته نرم‌افزاری، داده‌ها، پایگاه داده و زیرساخت اجرایی به‌صورت منطقی ایزوله بوده و به‌طور مستقل اداره می‌شود. هیچ سامانه خارجی اجازه دسترسی مستقیم به اجزای داخلی، پایگاه داده یا فضای ذخیره‌سازی اصلی آن را ندارد.

- تمام ارتباطات با سامانه‌های خارجی باید صرفاً از طریق قراردادهای رسمی، مستند، نسخه‌بندی‌شده و
  کنترل‌شده انجام شود.
- درخواست‌ها و پاسخ‌های موردنیاز برای عملیات فوری می‌توانند به‌صورت همگام و از طریق همین قراردادها
  انجام شوند؛ اما تبادل رویدادها و پردازش‌های سنگین باید منحصراً به‌صورت ناهمگام اجرا شوند.
- سامانه آرشیو باید بدون اتصال به سرویس‌های هوش مصنوعی نیز تمام قابلیت‌های اصلی خود را به‌طور
  مستقل ارائه کند.
- سرویس‌های هوش مصنوعی مجاز به دسترسی مستقیم به پایگاه داده و فضای ذخیره‌سازی اصلی آرشیو نیستند و
  صرفاً از طریق رابط‌های کنترل‌شده و مجاز می‌توانند به اطلاعات دسترسی داشته باشند.
- طراحی سامانه باید حفاظت از یکپارچگی و اصالت اسناد و فراداده‌ها را در تمام چرخه عمر آن‌ها
  تضمین کند و سازوکارهای نسخه‌بندی، پشتیبان‌گیری، بازیابی، نگهداری و حذف کنترل‌شده اطلاعات را
  پشتیبانی نماید.
- **چرایی**: ایزوله‌سازی سخت‌گیرانه، اعتبار و تداوم عملیاتی آرشیو را حفظ می‌کند و هم‌زمان تعامل
  ایمن و بدون وابستگی مستقیم با سامانه‌های بیرونی و هوش مصنوعی را ممکن می‌سازد.

### III. Standard, Stable & Lock-In-Free Stack / استک استاندارد، پایدار و بدون قفل‌شدگی داده

**English**:
All technology selections MUST be based on open standards, maturity, stability, security,
maintainability, and data portability so that stored documents and metadata remain free from vendor
or format lock-in.

- Every dependency, library, or auxiliary service MUST demonstrate a clear technical necessity and
  measurable value; unnecessary components and unjustified complexity MUST be excluded.
- Concrete technology stack selections (languages, frameworks, databases, tools, and packages) are
  explicitly deferred to the `plan.md` phase and MUST NOT be mandated in this Constitution.
- **Rationale**: Keeping governance technology-agnostic preserves objective stack evaluation during
  planning while enforcing long-term sustainability and data portability.

**فارسی**:
انتخاب فناوری‌ها باید بر اساس استانداردهای باز، بلوغ، پایداری، امنیت، قابلیت نگهداری و قابلیت
انتقال داده انجام شود تا اسناد و فراداده‌ها دچار قفل‌شدگی فناوری یا فروشنده نشوند.

- هرگونه وابستگی، کتابخانه یا سرویس جانبی باید ضرورت و ارزش فنی مشخصی داشته باشد و از افزودن
  اجزای غیرضروری و پیچیدگی‌های فاقد توجیه فنی پرهیز شود.
- انتخاب استک فنی (شامل زبان‌ها، فریم‌ورک‌ها، پایگاه‌های داده، ابزارها و پکیج‌های خاص) به مرحله
  `plan.md` موکول می‌شود و در این قانون اساسی تثبیت نمی‌گردد.
- **چرایی**: مستقل‌نگه‌داشتن قانون اساسی از تکنولوژی، ارزیابی بی‌طرفانه استک فنی را در مرحله
  طراحی تضمین کرده و پایداری و قابلیت انتقال داده‌ها را در بلندمدت حفظ می‌کند.

### IV. Enterprise Security, Authentication & Auditability (NON-NEGOTIABLE) / امنیت سازمانی، احراز هویت و ممیزی (غیرقابل‌مذاکره)

**English**:
Enterprise-grade security and accountability MUST be enforced as foundational system properties:

- The system MUST support centralized enterprise authentication and Role-Based and Attribute-Based
  Access Control (RBAC/ABAC).
- Authorization MUST enforce the Principle of Least Privilege and Default Deny (no access is
  granted unless explicitly authorized).
- All user and external inputs MUST undergo strict validation prior to processing.
- Permission and authorization checks MUST be enforced server-side across every access path,
  including user interfaces, APIs, and background processes.
- Storing hardcoded secrets, credentials, passwords, API keys, tokens, or private keys in source
  code, tracked configuration files, or version control history is strictly prohibited; all secrets
  MUST be supplied externally through secure runtime configuration or secret-management mechanisms.
- All security and operational events MUST be recorded in a complete, reportable, and auditable
  Audit Log; sensitive data (such as credentials, secrets, or protected confidential payloads)
  MUST NOT be written to logs.
- **Rationale**: Archival records carry legal, organizational, and compliance sensitivity that
  requires verifiable, server-enforced access control and tamper-aware accountability.

**فارسی**:
امنیت در تراز سازمانی و قابلیت ممیزی باید به‌عنوان ویژگی‌های بنیادین و غیرقابل‌مذاکره سامانه
اعمال شوند:

- سامانه باید از احراز هویت متمرکز سازمانی و کنترل دسترسی مبتنی بر نقش و ویژگی (RBAC/ABAC)
  پشتیبانی کند.
- نظام مجوزدهی باید اصل حداقل سطح دسترسی (Least Privilege) و عدم اعطای دسترسی به‌صورت پیش‌فرض
  (Default Deny) را اعمال نماید.
- تمام ورودی‌های کاربران و سامانه‌های خارجی باید پیش از پردازش، تحت اعتبارسنجی سخت‌گیرانه قرار
  گیرند.
- کنترل مجوزها باید در سمت سرور و برای تمامی مسیرهای دسترسی، شامل رابط کاربری، APIها و پردازش‌های
  پس‌زمینه، اعمال شود.
- ذخیره هرگونه راز، اطلاعات احراز هویت، گذرواژه، کلید API، توکن یا کلید خصوصی به‌صورت کدگذاری‌شده
  (Hardcoded) در کد منبع، فایل‌های پیکربندی تحت ردیابی یا تاریخچه کنترل نسخه اکیداً ممنوع است؛
  تمامی اسرار باید از طریق پیکربندی ایمن زمان اجرا یا سازوکارهای مدیریت اسرار تأمین شوند.
- تمام وقایع امنیتی و عملیاتی باید در گزارش ممیزی کامل، قابل گزارش‌گیری و قابل ممیزی (Audit Log)
  ثبت شوند و ثبت هرگونه اطلاعات حساس (مانند اطلاعات احراز هویت، کلیدهای محرمانه یا محتوای حساس)
  در لاگ‌ها ممنوع است.
- **چرایی**: اسناد آرشیوی دارای حساسیت حقوقی و سازمانی هستند و نیازمند کنترل دسترسی قابل‌راستی‌آزمایی
  در سمت سرور و پاسخ‌گویی شفاف در ممیزی‌ها می‌باشند.

### V. Strict Spec-Driven Development (NON-NEGOTIABLE) / توسعه مبتنی بر مشخصات سخت‌گیرانه (غیرقابل‌مذاکره)

**English**:
All engineering work MUST follow approved project specifications and design artifacts:

- Writing application code, adding dependencies, or modifying architecture outside approved project
  documents is strictly prohibited.
- Whenever any defect, ambiguity, conflict, or change requirement in requirements or design is
  discovered during development, implementation of the affected area MUST halt immediately.
- Work on the affected area MUST NOT resume until a formal change proposal is submitted, the
  corresponding specification or design documents are updated, and explicit approval is granted.
- **Rationale**: Enforcing specification alignment prevents silent requirement drift, undocumented
  architectural shortcuts, and costly rework.

**فارسی**:
تمامی فعالیت‌های مهندسی باید صرفاً منطبق بر اسناد مشخصات و طراحی تأییدشده پروژه انجام شوند:

- هرگونه کدنویسی، افزودن وابستگی یا تغییر معماری خارج از اسناد تأییدشده پروژه اکیداً ممنوع است.
- در صورت شناسایی هرگونه نقص، ابهام، تعارض یا نیاز به تغییر در نیازمندی‌ها و طراحی طی مراحل
  توسعه، ادامه پیاده‌سازی بخش مرتبط باید فوراً متوقف شود.
- ازسرگیری پیاده‌سازی بخش مرتبط تا زمان ارائه پیشنهاد اصلاح، به‌روزرسانی اسناد مربوطه و دریافت
  تأیید صریح آن‌ها ممنوع است.
- **چرایی**: التزام کامل به اسناد تأییدشده از انحراف خاموش نیازمندی‌ها، میان‌برهای معماری
  ثبت‌نشده و دوباره‌کاری‌های پرهزینه جلوگیری می‌کند.

### VI. Incremental Execution & Mandatory Testing / اجرای گام‌به‌گام و تست اجباری

**English**:
Development MUST proceed in small, independent, controllable increments backed by mandatory
verification:

- Every increment MUST include automated or verifiable tests proportionate to the type and scope of
  the change.
- Test and regression execution results for each increment MUST be reviewed and verified, and
  advancing to the next step or phase is strictly prohibited until explicit approval is granted by
  the project owner (human).
- Previously implemented and accepted capabilities MUST be protected through regression tests to
  prevent degradation or breakage of accepted functionality.
- **Rationale**: Incremental delivery paired with mandatory regression protection and explicit human
  sign-off keeps risk bounded and ensures continuous confidence in archival correctness.

**فارسی**:
توسعه سامانه باید در گام‌های کوچک، مستقل و قابل‌کنترل و همراه با راستی‌آزمایی اجباری پیش برود:

- برای هر گام باید تست‌های متناسب با نوع و دامنه تغییر اجرا شود.
- نتایج اجرای تست‌ها و تست‌های رگرسیون هر گام باید بررسی و راستی‌آزمایی شوند و ورود به گام یا
  فاز بعدی تا پیش از دریافت تأیید صریح مالک پروژه (انسان) اکیداً ممنوع است.
- قابلیت‌های پیاده‌سازی‌شده و تأییدشده در مراحل قبلی باید از طریق تست‌های رگرسیون محافظت شوند تا
  از تخریب عملکردهای پذیرفته‌شده جلوگیری گردد.
- **چرایی**: تحویل تدریجی همراه با پوشش رگرسیون و تأیید صریح انسانی، ریسک تغییرات را مهار کرده و
  اطمینان مستمر از صحت عملکرد آرشیو را تضمین می‌کند.

### VII. Code Transparency & Synchronized Documentation / شفافیت کد و مستندسازی همگام

**English**:
Code and documentation MUST remain clear, maintainable, and synchronized with reality:

- Project source code MUST be readable, well-structured, and comprehensible to human developers.
- Code comments MUST explain the rationale behind technical decisions, operational constraints, and
  complex or non-obvious logic rather than restating self-evident statements.
- Technical and operational documentation MUST continuously match the actual state of the
  implementation.
- `PROJECT_STATE.md` MUST be updated with every commit to accurately reflect actual project status,
  completed capabilities, changes made, known issues, and next steps.
- Documentation MUST NOT replace or contradict approved Specifications.
- **Rationale**: Transparent code and continuously synchronized state tracking reduce onboarding
  friction, prevent operational surprises, and keep human and agent collaborators aligned.

**فارسی**:
کد و مستندات پروژه باید همواره شفاف، قابل نگهداری و منطبق با وضعیت واقعی سامانه باشند:

- کدهای پروژه باید خوانا، ساختاریافته و قابل‌فهم برای توسعه‌دهندگان انسانی باشند.
- کامنت‌گذاری باید منطق تصمیم‌های فنی، محدودیت‌ها و بخش‌های پیچیده یا غیرآشکار کد را توضیح دهد.
- مستندات فنی و عملیاتی باید همواره با وضعیت واقعی پیاده‌سازی منطبق باشند.
- فایل `PROJECT_STATE.md` باید با هر Commit به‌روزرسانی شود و وضعیت واقعی پروژه، قابلیت‌های
  تکمیل‌شده، تغییرات انجام‌شده، مشکلات شناخته‌شده و مراحل بعدی را به‌دقت منعکس کند.
- مستندات نباید جایگزین Specificationهای تأییدشده شوند یا با آن‌ها مغایرت داشته باشند.
- **چرایی**: کد شفاف و ثبت همگام وضعیت واقعی پروژه، خطای عملیاتی را کاهش می‌دهد و درک مشترک میان
  اعضای تیم و ابزارهای هوشمند را حفظ می‌کند.

## Architectural & Technology Boundaries / مرزهای معماری و فناوری

**English**:
- **Technology-Agnostic Governance**: This Constitution intentionally omits specific tools,
  frameworks, databases, and packages. Technology stack evaluation, trade-off analysis, and final
  selection MUST be performed and justified in `plan.md` against Principles I through IV.
- **External & AI Integration Boundary**: External systems and AI services interact with
  Archive-Documents exclusively across versioned, authorized contracts. Core archive availability,
  correctness, and lifecycle operations MUST NOT degrade if external or AI services are
  unavailable.
- **Data Portability & Lifecycle Guarantees**: Archival assets and their associated metadata MUST
  remain exportable and verifiable without proprietary lock-in, with end-to-end support for
  integrity verification, versioning, backup, recovery, retention, and controlled deletion.

**فارسی**:
- **حاکمیت مستقل از تکنولوژی**: این قانون اساسی به‌صورت آگاهانه از ذکر نام ابزارها، فریم‌ورک‌ها،
  پایگاه‌های داده و پکیج‌های خاص خودداری می‌کند. ارزیابی، تحلیل گزینه‌ها و انتخاب نهایی استک فنی
  باید در مرحله `plan.md` و منطبق با اصول اول تا چهارم مستند و توجیه شود.
- **مرز تعامل با سامانه‌های بیرونی و هوش مصنوعی**: تعامل سامانه‌های خارجی و سرویس‌های هوش مصنوعی با
  Archive-Documents منحصراً از طریق قراردادهای نسخه‌بندی‌شده و مجاز انجام می‌شود. دسترس‌پذیری، صحت
  و عملیات چرخه عمر آرشیو نباید در صورت قطع یا نبود سرویس‌های خارجی یا هوش مصنوعی دچار اختلال شود.
- **تضمین انتقال‌پذیری و چرخه عمر داده**: اسناد آرشیوی و فراداده‌های آن‌ها باید بدون قفل‌شدگی
  انحصاری قابل انتقال و راستی‌آزمایی باشند و از یکپارچگی، نسخه‌بندی، پشتیبان‌گیری، بازیابی، نگهداری
  و حذف کنترل‌شده در سراسر چرخه عمر پشتیبانی کنند.

## Development Workflow & Quality Gates / جریان کار توسعه و گیت‌های کیفیت

**English**:
Every feature and change MUST pass the following mandatory gates in order:

1. **Specification Gate**: Requirements and acceptance criteria MUST be documented and explicitly
   approved before technical planning or implementation begins (Principle V).
2. **Plan & Constitution Check Gate**: Technical plans (`plan.md`) MUST justify technology choices
   against Principles I–IV, define contract boundaries, and record any necessary complexity
   justification before task breakdown.
3. **Incremental Verification & Regression Gate**: Each implementation step MUST execute
   scope-appropriate tests plus regression tests protecting previously accepted behavior; advancing
   to the next step or phase is strictly prohibited until test and regression results are reviewed
   and explicit approval is granted by the project owner (human) (Principle VI).
4. **Security & Audit Verification Gate**: All new or modified access paths (UI, APIs, background
   jobs) MUST verify server-side authorization, input validation, Default Deny behavior, absence of
   hardcoded secrets in source code, tracked configuration files, or version control history, and
   Audit Log coverage free of sensitive data (Principle IV).
5. **Documentation & State Sync Gate**: Before completing any commit, affected technical or
   operational documentation and `PROJECT_STATE.md` MUST be updated to match the actual
   implementation without contradicting approved Specifications (Principle VII).

**فارسی**:
هر قابلیت و هر تغییر باید به ترتیب از گیت‌های اجباری زیر عبور کند:

1. **گیت مشخصات (Specification Gate)**: نیازمندی‌ها و معیارهای پذیرش باید پیش از شروع طراحی فنی
   یا پیاده‌سازی، مستند و به‌صراحت تأیید شوند (اصل پنجم).
2. **گیت طرح فنی و انطباق با قانون اساسی (Plan & Constitution Check Gate)**: سند `plan.md` باید
   انتخاب‌های فنی را در برابر اصول اول تا چهارم توجیه کند، مرزهای قراردادی را مشخص نماید و هرگونه
   پیچیدگی ضروری را پیش از شکست کارها مستند سازد.
3. **گیت راستی‌آزمایی گام‌به‌گام و رگرسیون (Incremental Verification & Regression Gate)**: در هر
   گام پیاده‌سازی، اجرای تست‌های متناسب با دامنه تغییر و تست‌های رگرسیون برای محافظت از قابلیت‌های
   پذیرفته‌شده قبلی الزامی است؛ ورود به گام یا فاز بعدی تا پیش از بررسی نتایج تست‌ها و دریافت
   تأیید صریح مالک پروژه (انسان) اکیداً ممنوع است (اصل ششم).
4. **گیت امنیت و ممیزی (Security & Audit Verification Gate)**: تمامی مسیرهای دسترسی جدید یا
   تغییریافته (رابط کاربری، APIها و پردازش‌های پس‌زمینه) باید از نظر کنترل مجوز سمت سرور،
   اعتبارسنجی ورودی، رفتار Default Deny، نبود هرگونه راز، گذرواژه یا کلید کدگذاری‌شده (Hardcoded)
   در کد منبع، فایل‌های پیکربندی تحت ردیابی یا تاریخچه کنترل نسخه، و ثبت وقایع Audit Log بدون
   اطلاعات حساس راستی‌آزمایی شوند (اصل چهارم).
5. **گیت همگام‌سازی مستندات و وضعیت پروژه (Documentation & State Sync Gate)**: پیش از ثبت هر
   Commit، مستندات فنی و عملیاتی مرتبط و فایل `PROJECT_STATE.md` باید با وضعیت واقعی پیاده‌سازی
   همگام شوند، بدون آنکه با Specificationهای تأییدشده مغایرت داشته باشند (اصل هفتم).

## Governance

**English**:
This Constitution supersedes all informal practices, ad-hoc conventions, and undocumented
decisions across the Archive-Documents project. Both the English and Persian texts are maintained
in strict synchronization and express identical binding rules.

- **Amendment Procedure**: Any proposed amendment MUST document the motivation, affected
  principles or sections, impact on existing specifications and plans, and a migration plan for
  any backward-incompatible change. Amendments take effect only after explicit approval by the
  project owner, with both English and Persian texts updated together.
- **Versioning Policy**: Constitution versions follow Semantic Versioning (`MAJOR.MINOR.PATCH`):
    - **MAJOR**: Backward-incompatible governance changes, principle removals, or fundamental
      redefinitions.
    - **MINOR**: Addition of new principles or sections, or materially expanded mandatory guidance.
    - **PATCH**: Clarifications, wording improvements, typo fixes, or non-semantic refinements.
- **Artifact Language Policy**: `constitution.md` MUST be maintained in strict synchronization
  across both English and Persian. All subsequent technical Spec Kit artifacts (`spec.md`,
  `plan.md`, `tasks.md`, and formal contracts) MUST be authored in English to ensure technical
  precision, context efficiency, and clean Markdown formatting; Persian explanations or summaries
  MAY be provided upon request.
- **Compliance Review**: Every specification review, implementation plan (`Constitution Check`),
  task review, and code review MUST verify compliance with all seven Core Principles. Any
  discovered conflict or ambiguity MUST trigger the halt-and-update protocol defined in Principle V.

**فارسی**:
این قانون اساسی بر تمامی روال‌های غیررسمی، قراردادهای موردی و تصمیم‌های مستندنشده در پروژه
Archive-Documents ارجحیت دارد. هر دو متن انگلیسی و فارسی به‌صورت کاملاً همگام نگهداری می‌شوند و
بیانگر قواعد الزام‌آور یکسانی هستند.

- **فرآیند اصلاح (Amendment Procedure)**: هر پیشنهاد اصلاح باید شامل انگیزه و توجیه تغییر، اصول یا
  بخش‌های متأثر، اثرگذاری بر مشخصات و طرح‌های موجود و برنامه مهاجرت (در صورت تغییر ناسازگار)
  باشد. اصلاحات صرفاً پس از تأیید صریح مالک پروژه و به‌روزرسانی هم‌زمان هر دو متن انگلیسی و فارسی
  لازم‌الاجرا می‌شوند.
- **سیاست نسخه‌گذاری (Versioning Policy)**: نسخه‌گذاری قانون اساسی تابع نسخه‌گذاری معنایی
  (`MAJOR.MINOR.PATCH`) است:
    - **MAJOR**: تغییرات ناسازگار با نسخه‌های پیشین، حذف اصول یا بازتعریف بنیادین قواعد حاکمیتی.
    - **MINOR**: افزودن اصل یا بخش جدید یا گسترش معنادار الزامات.
    - **PATCH**: شفاف‌سازی‌ها، بهبود نگارش، اصلاح غلط‌های املایی یا بازبینی‌های غیرمعنایی.
- **سیاست زبان اسناد (Artifact Language Policy)**: فایل `constitution.md` باید به‌صورت کاملاً
  همگام در هر دو زبان انگلیسی و فارسی نگهداری شود. تمامی اسناد فنی بعدی در Spec Kit (شامل
  `spec.md`، `plan.md`، `tasks.md` و قراردادهای رسمی) باید به زبان انگلیسی تدوین شوند تا دقت فنی،
  بهره‌وری زمینه و قالب‌بندی تمیز Markdown تضمین گردد؛ ارائه توضیح یا خلاصه فارسی در صورت درخواست
  مجاز است.
- **بازبینی انطباق (Compliance Review)**: در تمامی مراحل بازبینی مشخصات، طرح پیاده‌سازی
  (`Constitution Check`)، بازبینی وظایف و بازبینی کد، انطباق کامل با هر هفت اصل بنیادین باید بررسی
  شود. مشاهده هرگونه تعارض یا ابهام موجب اجرای فوری قاعده توقف و به‌روزرسانی اسناد در اصل پنجم
  خواهد شد.

**Version**: 1.1.0 | **Ratified**: 2026-11-27 | **Last Amended**: 2026-11-28
