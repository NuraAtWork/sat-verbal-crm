import {
  KNOWN_STAGE,
  STAGE_DAYS,
  nextStage,
  type GrammarBackend,
  type GrammarRule,
  type GrammarSession,
  type GrammarStats,
} from '../grammar'
import { dayStart } from '../vocab'

// Демо тренера грамматики (#/grammar/demo): три правила Boundaries и три группы связок Transitions
// с собственными примерами, прогресс хранится в этом браузере. Основной набор правил лежит в базе,
// не в репозитории.

const RULES: GrammarRule[] = [
  {
    id: 'demo-two-clauses',
    skill: 'boundaries',
    rank: 1,
    title: 'Два полных предложения рядом',
    summary: 'Два полных предложения разделяют **точкой**, **точкой с запятой** или **запятой + and / but / so / or / yet / for / nor**.',
    body:
      'Полное предложение — это кусок, у которого есть своё подлежащее и сказуемое и который звучит законченно сам по себе.\n\nОдна запятая между двумя такими кусками — ошибка comma splice. Без знака вообще — run-on.',
    examples: [
      { text: 'The ferry left at dawn**;** the harbor was still dark.', ok: true, note: '«;» — оба куска полные' },
      { text: 'The ferry left at dawn**, but** the harbor was still dark.', ok: true, note: 'запятая + союз' },
      { text: 'The ferry left at dawn**,** the harbor was still dark.', ok: false, note: 'одна запятая — comma splice' },
      { text: 'The ferry left at dawn the harbor was still dark.', ok: false, note: 'ничего — run-on' },
    ],
    tip: 'Закрой правую часть рукой: левая звучит как законченное предложение? Теперь наоборот. Обе «да» — нужен один из трёх способов.',
    items: [
      {
        id: 'd1',
        level: 1,
        structure: 'two-clauses',
        text: 'Most desert lizards rest in the shade at ____ can reach temperatures above 60°C.',
        answer: 0,
        options: [
          { text: 'midday; the ground', why: 'Верно: «;» между двумя полными предложениями.' },
          { text: 'midday, the ground', why: 'Одна запятая между полными предложениями.', trap: 'comma-splice' },
          { text: 'midday the ground', why: 'Предложения слиты без знака.', trap: 'run-on' },
          { text: 'midday, and, the ground', why: 'После and запятая не нужна.', trap: 'double-conj' },
        ],
      },
      {
        id: 'd2',
        level: 1,
        structure: 'two-clauses',
        text: 'The orchestra rehearsed the symphony for three ____ conductor still asked for one more run-through.',
        answer: 0,
        options: [
          { text: 'weeks, yet the', why: 'Верно: запятая + союз yet.' },
          { text: 'weeks yet the', why: 'Союз без запятой между полными предложениями.', trap: 'run-on' },
          { text: 'weeks, the', why: 'Одна запятая — comma splice.', trap: 'comma-splice' },
          { text: 'weeks; yet, the', why: '«;» уже разделяет предложения, союз после неё лишний.', trap: 'double-conj' },
        ],
      },
      {
        id: 'd3',
        level: 2,
        structure: 'two-clauses',
        text: 'Early mapmakers often filled unexplored regions with drawings of sea ____ were simply guesses about what lay beyond the coast.',
        answer: 0,
        options: [
          { text: 'creatures. These images', why: 'Верно: точка между двумя полными предложениями.' },
          { text: 'creatures, these images', why: 'Одна запятая между полными предложениями.', trap: 'comma-splice' },
          { text: 'creatures these images', why: 'Нет никакой границы.', trap: 'run-on' },
          { text: 'creatures and these images', why: 'Союз без запятой между полными предложениями.', trap: 'run-on' },
        ],
      },
      {
        id: 'd4',
        level: 3,
        structure: 'two-clauses',
        text: 'For decades, engineers believed the bridge could carry only light ____ tests conducted in 2019 showed that its steel frame was far stronger than expected.',
        answer: 0,
        options: [
          { text: 'traffic; however,', why: 'Верно: «;» между предложениями, however со своей запятой.' },
          { text: 'traffic, however,', why: 'However — не союз: с одними запятыми это comma splice.', trap: 'adverb-comma' },
          { text: 'traffic however', why: 'Нет границы между предложениями.', trap: 'run-on' },
          { text: 'traffic, however;', why: 'However отнесено к первому предложению, а противопоставление начинается во втором.', trap: 'adverb-side' },
        ],
        note: 'However, therefore, for example, instead — не союзы. Между двумя предложениями перед ними нужна «;» или точка.',
      },
    ],
  },
  {
    id: 'demo-insert',
    skill: 'boundaries',
    rank: 2,
    title: 'Вставка — в парных знаках',
    summary: 'Кусок, который можно вычеркнуть без потери смысла, берут в пару одинаковых знаков: **, … ,** или **— … —** или **( … )**.',
    body:
      'Вставка — это уточнение внутри предложения: приложение (a retired pilot), which-клауза, оборот. Если её открыли запятой, закрыть надо тоже запятой; открыли тире — тире.\n\nПроверка: прочитай предложение без вставки. Оно должно остаться правильным.',
    examples: [
      { text: 'My neighbor**,** a retired pilot**,** still flies on weekends.', ok: true },
      { text: 'My neighbor**—**a retired pilot**—**still flies on weekends.', ok: true },
      { text: 'My neighbor**,** a retired pilot still flies on weekends.', ok: false, note: 'вставку открыли и не закрыли' },
      { text: 'My neighbor**,** a retired pilot**—**still flies on weekends.', ok: false, note: 'пара из разных знаков' },
    ],
    tip: 'Найди, где вставка начинается, — и посмотри, каким знаком. Закрывающий знак должен быть таким же.',
    items: [
      {
        id: 'd5',
        level: 1,
        structure: 'insert',
        text: 'The architect, who designed the city library in ____ turned an old warehouse into a school.',
        answer: 0,
        options: [
          { text: '1931, later', why: 'Верно: вставка открыта запятой и закрыта запятой.' },
          { text: '1931 later', why: 'Вставку открыли и не закрыли.', trap: 'unpaired' },
          { text: '1931; later', why: '«;» требует полных предложений с обеих сторон.', trap: 'semicolon-misuse' },
          { text: '1931—later', why: 'Открыли запятой — закрывать нужно запятой.', trap: 'unpaired' },
        ],
      },
      {
        id: 'd6',
        level: 2,
        structure: 'insert',
        text: 'Saffron—the dried threads of a small purple ____ more per gram than almost any other spice.',
        answer: 0,
        options: [
          { text: 'crocus—costs', why: 'Верно: вставка между двумя тире.' },
          { text: 'crocus, costs', why: 'Открыли тире — закрывать нужно тире.', trap: 'unpaired' },
          { text: 'crocus costs', why: 'Вставку не закрыли.', trap: 'unpaired' },
          { text: 'crocus; costs', why: '«;» здесь разрывает подлежащее и сказуемое.', trap: 'semicolon-misuse' },
        ],
      },
      {
        id: 'd7',
        level: 2,
        structure: 'insert',
        text: 'The old lighthouse ____ is now a small museum about local shipwrecks.',
        answer: 0,
        options: [
          { text: '(built in 1874)', why: 'Верно: скобки — тоже пара, после них знак не нужен.' },
          { text: '(built in 1874),', why: 'Запятая после скобки отделяет подлежащее от сказуемого.', trap: 'extra-punct' },
          { text: ', built in 1874', why: 'Вставку открыли и не закрыли.', trap: 'unpaired' },
          { text: '—built in 1874,', why: 'Пара из разных знаков.', trap: 'unpaired' },
        ],
      },
      {
        id: 'd8',
        level: 3,
        structure: 'insert',
        text: 'Honeybees, which can recognize individual human faces after only a few training ____ to remember a reward for several days.',
        answer: 0,
        options: [
          { text: 'sessions, are able', why: 'Верно: which-вставка закрыта запятой, дальше сказуемое are able.' },
          { text: 'sessions are able', why: 'Which-вставку не закрыли — читатель не видит, где начинается сказуемое.', trap: 'unpaired' },
          { text: 'sessions; are able', why: '«;» отрезает сказуемое от подлежащего.', trap: 'semicolon-misuse' },
          { text: 'sessions. Are able', why: 'Точка оставляет оба куска неполными.', trap: 'fragment' },
        ],
      },
    ],
  },
  {
    id: 'demo-essential',
    skill: 'boundaries',
    rank: 3,
    title: 'Звание + имя — без запятых',
    summary: 'Если описание стоит **перед** именем (painter Ana Ruiz, the botanist Leo Park), между ними ничего не ставят.',
    body:
      'Описание перед именем работает как часть имени: оно уточняет, о каком человеке речь, и вычеркнуть его нельзя. Поэтому ни запятой, ни двоеточия, ни тире.\n\nЕсли же имя стоит первым, а описание после него, это вставка: Ana Ruiz, a painter, …',
    examples: [
      { text: 'Painter Ana Ruiz opened the exhibition.', ok: true },
      { text: 'Ana Ruiz**,** a painter**,** opened the exhibition.', ok: true, note: 'описание после имени — вставка' },
      { text: 'Painter**,** Ana Ruiz**,** opened the exhibition.', ok: false, note: 'запятые разорвали «звание + имя»' },
      { text: 'Painter**:** Ana Ruiz opened the exhibition.', ok: false, note: 'двоеточие после неполного предложения' },
    ],
    tip: 'Описание стоит перед именем и без артикля a/an? Тогда никаких знаков.',
    items: [
      {
        id: 'd9',
        level: 1,
        structure: 'essential',
        text: 'Last spring, marine ____ led a survey of the coral reefs near the island.',
        answer: 0,
        options: [
          { text: 'biologist Rosa Lindqvist', why: 'Верно: звание перед именем — без знаков.' },
          { text: 'biologist, Rosa Lindqvist,', why: 'Запятые разорвали «звание + имя».', trap: 'false-insert' },
          { text: 'biologist: Rosa Lindqvist', why: 'Двоеточие после неполного предложения.', trap: 'colon-misuse' },
          { text: 'biologist, Rosa Lindqvist', why: 'Лишняя запятая между званием и именем.', trap: 'extra-punct' },
        ],
      },
      {
        id: 'd10',
        level: 2,
        structure: 'essential',
        text: 'The documentary follows ____ as she restores a nineteenth-century violin.',
        answer: 0,
        options: [
          { text: 'instrument maker Hana Okafor', why: 'Верно: описание перед именем — без знаков.' },
          { text: 'instrument maker, Hana Okafor,', why: 'Запятые превращают имя во вставку, а оно обязательно.', trap: 'false-insert' },
          { text: 'instrument maker—Hana Okafor', why: 'Тире разрывает глагол и дополнение.', trap: 'extra-punct' },
          { text: 'instrument maker, Hana Okafor', why: 'Лишняя запятая.', trap: 'extra-punct' },
        ],
      },
      {
        id: 'd11',
        level: 2,
        text: 'According to the economic ____ cities with more public libraries tend to have higher rates of small-business creation.',
        answer: 0,
        options: [
          { text: 'historian Marcus Webb,', why: 'Верно: звание + имя слитно, запятая закрывает вводный оборот According to….' },
          { text: 'historian, Marcus Webb,', why: 'Запятая разорвала «звание + имя».', trap: 'false-insert' },
          { text: 'historian Marcus Webb', why: 'Не хватает запятой после вводного оборота.', trap: 'missing-comma' },
          { text: 'historian: Marcus Webb,', why: 'Двоеточие после неполного предложения.', trap: 'colon-misuse' },
        ],
      },
      {
        id: 'd12',
        level: 3,
        text: 'The prize committee praised the novel by Kenyan ____ calling its final chapter “a quiet masterpiece.”',
        answer: 0,
        options: [
          { text: 'author Wanjiru Kamau,', why: 'Верно: «автор + имя» слитно; запятая отделяет оборот calling….' },
          { text: 'author, Wanjiru Kamau,', why: 'Запятая разорвала «автор + имя».', trap: 'false-insert' },
          { text: 'author Wanjiru Kamau', why: 'Без запятой оборот calling… прилипает к имени.', trap: 'missing-comma' },
          { text: 'author, Wanjiru Kamau', why: 'Лишняя запятая и нет запятой перед оборотом.', trap: 'extra-punct' },
        ],
      },
    ],
  },
  {
    id: 'demo-tr-cause',
    skill: 'transitions',
    rank: 1,
    title: 'Следствие: therefore, thus, as a result',
    summary:
      'Если текст после пропуска — **вывод** или **результат** того, что сказано до него, ставят **therefore / thus / hence / consequently / as a result / accordingly**.',
    body:
      'Проверка: вставь между частями «поэтому» — «A. Поэтому B». Звучит естественно — это следствие.\n\nГлавная ловушка — направление. Если B случилось **несмотря на** A, нужна связка «и всё же» (nevertheless, still), а не therefore. Вторая — пример: for example подходит, только если B — частный случай A, а не его результат.',
    examples: [
      { text: 'The bridge was closed for repairs. **Therefore,** commuters took the ferry.', ok: true, note: 'мост закрыт → поэтому паром' },
      { text: 'The museum cut its opening hours. **As a result,** fewer school groups visited.', ok: true },
      { text: 'The bridge was closed for repairs. **Nevertheless,** commuters took the ferry.', ok: false, note: 'паром — ожидаемый результат, а не «вопреки»' },
      { text: 'The factory installed new filters. **For example,** the river downstream became cleaner.', ok: false, note: 'чистая река — результат, а не пример' },
    ],
    tip: 'Скажи про себя: «A, и поэтому B». Логично — следствие. Хочется сказать «A, но всё равно B» — это группа «вопреки».',
    items: [
      {
        id: 't1',
        level: 1,
        text: 'Glass frogs have almost transparent skin on their bellies. ____ researchers can watch the frogs’ hearts beating without any special equipment.',
        answer: 0,
        options: [
          { text: 'As a result,', why: 'Верно: прозрачная кожа — причина, видно сердце — следствие.' },
          { text: 'Nevertheless,', why: 'Видно сердце не вопреки прозрачной коже, а благодаря ей.', trap: 'tr-direction' },
          { text: 'For example,', why: 'Это не частный случай прозрачной кожи, а её результат.', trap: 'tr-example' },
          { text: 'Similarly,', why: 'Похожего случая здесь нет — речь об одной и той же лягушке.', trap: 'tr-similar' },
        ],
      },
      {
        id: 't2',
        level: 2,
        text: 'The city replaced its diesel buses with electric ones in 2021. Air sensors along the main bus routes soon recorded far lower levels of soot; ____ the council voted to extend the program to school buses.',
        answer: 0,
        options: [
          { text: 'accordingly,', why: 'Верно: данные датчиков — причина решения совета.' },
          { text: 'in contrast,', why: 'Решение совета продолжает успех программы, а не противоречит ему.', trap: 'tr-false-turn' },
          { text: 'for instance,', why: 'Голосование — не пример снижения сажи.', trap: 'tr-example' },
          { text: 'previously,', why: 'Совет голосовал после замеров, а не раньше; и связь здесь логическая.', trap: 'tr-time' },
        ],
      },
      {
        id: 't3',
        level: 2,
        text: 'Most moss species need constant moisture to reproduce, since their sperm cells must swim through water to reach an egg. ____ mosses are rare in deserts and grow mainly in shaded, damp places.',
        answer: 0,
        options: [
          { text: 'Hence,', why: 'Верно: нужна влага → поэтому мхи растут во влажных местах.' },
          { text: 'For example,', why: 'Редкость мхов в пустыне — следствие, а не пример.', trap: 'tr-example' },
          { text: 'For instance,', why: 'То же, что for example: оба варианта неверны вместе.', trap: 'tr-example' },
          { text: 'However,', why: 'Противоречия нет: вторая часть вытекает из первой.', trap: 'tr-false-turn' },
        ],
      },
      {
        id: 't4',
        level: 3,
        text: 'Early telescopes bent different colors of light by slightly different amounts, so stars appeared surrounded by faint rainbow halos. Isaac Newton concluded that lenses could never fully solve this problem; ____ he designed a telescope that gathered light with a curved mirror instead.',
        answer: 0,
        options: [
          { text: 'consequently,', why: 'Верно: вывод Ньютона о линзах — причина, зеркальный телескоп — следствие.' },
          { text: 'nevertheless,', why: 'Ньютон построил зеркальный телескоп не вопреки своему выводу, а из-за него.', trap: 'tr-direction' },
          { text: 'in other words,', why: 'Вторая часть не пересказывает первую — в ней новое действие.', trap: 'tr-detail' },
          { text: 'similarly,', why: 'Это не похожий случай, а решение той же проблемы.', trap: 'tr-similar' },
        ],
        note: 'Слово instead в конце относится к зеркалу вместо линз и связь между частями не задаёт: вывод → решение, то есть следствие.',
      },
    ],
  },
  {
    id: 'demo-tr-despite',
    skill: 'transitions',
    rank: 2,
    title: 'Вопреки ожиданию: nevertheless, still, even so',
    summary:
      'Если после пропуска идёт то, чего **не ждёшь** после сказанного, — «и всё же», — ставят **nevertheless / nonetheless / still / even so / that said / regardless**.',
    body:
      'Проверка: вставь «но всё равно» — «A. Но всё равно B». Если B спорит с ожиданием, которое создаёт A, это «вопреки».\n\nГлавная ловушка — обратная: выбрать therefore там, где B не следует из A, а идёт против. Вторая — увидеть поворот там, где его нет: если B подтверждает A, нужен indeed или in fact, а не nevertheless.',
    examples: [
      { text: 'The trail was steep and muddy. **Nevertheless,** the hikers reached the summit by noon.', ok: true, note: 'грязь мешала — но всё равно дошли' },
      { text: 'The theory has never been tested directly. **Still,** most physicists accept it.', ok: true },
      { text: 'The trail was steep and muddy. **Therefore,** the hikers reached the summit by noon.', ok: false, note: 'крутая тропа — не причина дойти быстро' },
      { text: 'The theory has never been tested directly. **For instance,** most physicists accept it.', ok: false, note: 'это не пример непроверенности' },
    ],
    tip: '«A, но всё равно B» — вопреки. «A, поэтому B» — следствие. Подставь оба и послушай, какое звучит честно.',
    items: [
      {
        id: 't5',
        level: 1,
        text: 'The violinist had injured her wrist only two weeks before the competition. ____ she performed the entire program and won first prize.',
        answer: 0,
        options: [
          { text: 'Nevertheless,', why: 'Верно: травма мешала, но она всё равно выступила и победила.' },
          { text: 'Therefore,', why: 'Травма — не причина победы.', trap: 'tr-direction' },
          { text: 'For example,', why: 'Победа — не пример травмы.', trap: 'tr-example' },
          { text: 'Likewise,', why: 'Похожего случая нет.', trap: 'tr-similar' },
        ],
      },
      {
        id: 't6',
        level: 2,
        text: 'Fossil evidence suggests that the giant ground sloth weighed as much as an elephant and could reach leaves six meters off the ground. ____ some paleontologists argue that the animal spent most of its time feeding on low grasses.',
        answer: 0,
        options: [
          { text: 'Even so,', why: 'Верно: мог дотянуться высоко — и всё же, по мнению части учёных, ел низкую траву.' },
          { text: 'Thus,', why: 'Низкая трава не следует из того, что ленивец доставал до высоких веток.', trap: 'tr-direction' },
          { text: 'Consequently,', why: 'То же, что thus, — два синонима, оба неверны.', trap: 'tr-direction' },
          { text: 'In particular,', why: 'Трава — не уточнение высоких веток, а противоположное.', trap: 'tr-detail' },
        ],
      },
      {
        id: 't7',
        level: 2,
        text: 'Translating poetry often means losing a poem’s rhymes and rhythm; ____ many readers know the works of Homer and Rumi only through translation.',
        answer: 0,
        options: [
          { text: 'still,', why: 'Верно: перевод теряет рифму — и всё же многие знают эти стихи только по переводам.' },
          { text: 'as a result,', why: 'Потеря рифмы — не причина читать переводы.', trap: 'tr-direction' },
          { text: 'that is,', why: 'Вторая часть не пересказывает первую.', trap: 'tr-detail' },
          { text: 'to that end,', why: 'До пропуска нет цели, ради которой что-то сделали.', trap: 'tr-unsupported' },
        ],
      },
      {
        id: 't8',
        level: 3,
        text: 'Bird species living on remote islands often lose some of their ability to fly, since they have few predators to escape. One island hawk, a strong and agile flier, at first appeared to be an exception to this pattern. ____ when researchers measured its wing bones, they found them lighter and shorter than those of its mainland relatives.',
        answer: 0,
        options: [
          { text: 'That said,', why: 'Верно: «казался исключением» — и всё же кости говорят, что ястреб подчиняется общему правилу.' },
          { text: 'Indeed,', why: 'Indeed подтвердил бы «исключение», а замеры говорят обратное.', trap: 'tr-missed-turn' },
          { text: 'Therefore,', why: 'Короткие кости не следуют из того, что ястреб казался исключением.', trap: 'tr-direction' },
          { text: 'For instance,', why: 'Замеры — не пример «исключения».', trap: 'tr-example' },
        ],
        note: 'Смотри на слова «at first appeared»: «сначала казалось» почти всегда готовит поворот.',
      },
    ],
  },
  {
    id: 'demo-tr-example',
    skill: 'transitions',
    rank: 3,
    title: 'Пример: for example, for instance',
    summary:
      '**For example / for instance** ставят, только если текст после пропуска — **частный случай** общей мысли, сказанной до него.',
    body:
      'Проверка — общее и частное. До пропуска должно быть утверждение о многих (многие насекомые, некоторые города), после — один конкретный случай этого утверждения.\n\nFor example — самая частая приманка в вариантах SAT. Если после пропуска результат — это следствие; если то же самое конкретнее — уточнение (specifically); если новый факт того же ряда — добавление (in addition).',
    examples: [
      { text: 'Many insects use sound to find mates. **For example,** male crickets rub their wings together to attract females.', ok: true, note: 'сверчки — один случай «многих насекомых»' },
      { text: 'Some metals are surprisingly soft. **For instance,** sodium can be cut with an ordinary knife.', ok: true },
      { text: 'The factory installed new filters. **For example,** the river downstream became cleaner.', ok: false, note: 'результат, а не пример: нужен as a result' },
      { text: 'The recipe calls for one unusual ingredient. **For example,** it uses a spoonful of black tea.', ok: false, note: 'ингредиент один — это уточнение (specifically)' },
    ],
    tip: 'Спроси: «это один из многих случаев того, что сказано выше?» Да — for example. То же самое, но точнее — specifically. Результат — therefore.',
    items: [
      {
        id: 't9',
        level: 1,
        text: 'Some plants protect themselves by producing chemicals that taste bitter to animals. ____ the leaves of the foxglove contain compounds that most grazing animals avoid.',
        answer: 0,
        options: [
          { text: 'For example,', why: 'Верно: наперстянка — один из случаев «некоторых растений».' },
          { text: 'However,', why: 'Противоречия нет: вторая часть подтверждает первую.', trap: 'tr-false-turn' },
          { text: 'As a result,', why: 'Листья наперстянки — не следствие общей мысли, а её случай.', trap: 'tr-unsupported' },
          { text: 'Finally,', why: 'Это не последний шаг во времени.', trap: 'tr-time' },
        ],
      },
      {
        id: 't10',
        level: 2,
        text: 'Several ancient cultures tracked the movements of Venus with remarkable accuracy. ____ Maya astronomers recorded the planet’s cycle in a table that predicted its appearances for more than a century.',
        answer: 0,
        options: [
          { text: 'For instance,', why: 'Верно: майя — одна из «нескольких древних культур».' },
          { text: 'Nonetheless,', why: 'Таблица майя не идёт вопреки сказанному — она его подтверждает.', trap: 'tr-false-turn' },
          { text: 'In other words,', why: 'Это не пересказ: появился конкретный народ и таблица.', trap: 'tr-detail' },
          { text: 'Similarly,', why: 'Similarly нужен для второго похожего случая, а здесь первый пример общей мысли.', trap: 'tr-similar' },
        ],
      },
      {
        id: 't11',
        level: 2,
        text: 'Urban heat islands form because pavement and rooftops absorb more sunlight than soil and plants do. Some cities have begun to fight the effect with lighter surfaces. ____ Los Angeles has coated dozens of streets with a gray reflective sealant.',
        answer: 0,
        options: [
          { text: 'For example,', why: 'Верно: Лос-Анджелес — один из «некоторых городов».' },
          { text: 'Still,', why: 'Покрытие улиц продолжает мысль о борьбе с жарой, поворота нет.', trap: 'tr-false-turn' },
          { text: 'Previously,', why: 'Связь логическая, а не по времени.', trap: 'tr-time' },
          { text: 'In conclusion,', why: 'Один город — не итог всего сказанного.', trap: 'tr-unsupported' },
        ],
        note: 'Пример относится ко второму предложению («некоторые города»), а не к первому.',
      },
      {
        id: 't12',
        level: 3,
        text: 'Many deep-sea animals produce their own light, but they use it for very different purposes. ____ the anglerfish dangles a glowing lure in front of its mouth to attract prey, while some shrimp release clouds of glowing fluid to confuse predators.',
        answer: 0,
        options: [
          { text: 'For instance,', why: 'Верно: рыба-удильщик и креветки — примеры «разных целей».' },
          { text: 'However,', why: 'Противопоставление (while) — внутри второго предложения, а между предложениями связь — пример.', trap: 'tr-false-turn' },
          { text: 'Similarly,', why: 'Это не новый похожий случай, а иллюстрация сказанного.', trap: 'tr-similar' },
          { text: 'Consequently,', why: 'Приманка удильщика — не следствие того, что животные светятся.', trap: 'tr-unsupported' },
        ],
      },
    ],
  },
]

interface Progress {
  stage: number
  reps: number
  lapses: number
  due: number
  introduced: number
}

/** Запись журнала ответов (как grammar_reviews) — для экрана «глазами преподавателя». */
interface LogEntry {
  t: number
  rule: string
  exercise: string
  correct: boolean
  trap?: string
  structureOk?: boolean
  ms: number
}

interface DemoState {
  progress: Record<string, Progress>
  log: LogEntry[]
  /** Последние показанные упражнения по правилам */
  recent: Record<string, string[]>
}

const KEY = 'sat-grammar-demo-v2'
const NEW_PER_DAY = 3
const DAY = 86_400_000
const HOUR = 3_600_000

function load(): DemoState {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '') as DemoState
    if (s && typeof s.progress === 'object' && Array.isArray(s.log)) return { ...s, recent: s.recent ?? {} }
  } catch {
    // нет сохранённого прогресса
  }
  return { progress: {}, log: [], recent: {} }
}

const save = (s: DemoState) => localStorage.setItem(KEY, JSON.stringify(s))

const isoDay = (t: number) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const grammarDemoBackend: GrammarBackend = {
  async session(): Promise<GrammarSession> {
    const s = load()
    const now = Date.now()
    const start = dayStart().getTime()
    const introduced = Object.values(s.progress).filter((p) => p.introduced >= start).length
    const due = RULES.flatMap((rule) => {
      const p = s.progress[rule.id]
      return p && p.due <= now ? [{ ...rule, stage: p.stage, reps: p.reps, recent: s.recent[rule.id] ?? [] }] : []
    })
    // новые правила — навыки по очереди, как в grammar_session
    const pending = RULES.filter((rule) => !s.progress[rule.id])
    const order = (r: GrammarRule) => pending.filter((x) => x.skill === r.skill).indexOf(r)
    const fresh = [...pending]
      .sort((a, b) => order(a) - order(b) || a.skill.localeCompare(b.skill))
      .slice(0, Math.max(0, NEW_PER_DAY - introduced))
    const days = new Set(s.log.filter((e) => e.exercise !== 'intro').map((e) => isoDay(e.t)))
    let streak = 0
    for (let d = days.has(isoDay(now)) ? now : now - DAY; days.has(isoDay(d)); d -= DAY) streak++
    return {
      student: null,
      new_per_day: NEW_PER_DAY,
      due,
      fresh,
      stats: {
        total: RULES.length,
        started: Object.keys(s.progress).length,
        known: Object.values(s.progress).filter((p) => p.stage >= KNOWN_STAGE).length,
        reviews_today: s.log.filter((e) => e.t >= start && e.exercise !== 'intro').length,
        streak,
      },
    }
  },

  async review({ ruleId, itemId, exercise, correct, trap, structureOk, ms }) {
    const s = load()
    const now = Date.now()
    const p = s.progress[ruleId]
    if (itemId) s.recent[ruleId] = [itemId, ...(s.recent[ruleId] ?? []).filter((id) => id !== itemId)].slice(0, 40)
    if (!p || exercise === 'intro') {
      if (!p) s.progress[ruleId] = { stage: 1, reps: 0, lapses: 0, due: now, introduced: now }
    } else if (exercise !== 'warmup') {
      const stage = nextStage(p.stage, correct)
      s.progress[ruleId] = {
        ...p,
        stage,
        reps: p.reps + 1,
        lapses: p.lapses + (correct ? 0 : 1),
        due: correct ? now + STAGE_DAYS[stage] * DAY - 6 * HOUR : now,
      }
    }
    const intro = exercise === 'intro' || !p
    s.log.push({
      t: now,
      rule: ruleId,
      exercise: intro ? 'intro' : exercise,
      correct: intro || correct,
      ...(!intro && !correct && trap && { trap }),
      ...(!intro && structureOk !== undefined && { structureOk }),
      ms: Math.round(ms),
    })
    save(s)
  },
}

// --- Управление демо ---------------------------------------------------------------

/** Начать демо с нуля. */
export function resetGrammarDemo() {
  localStorage.removeItem(KEY)
}

/**
 * «Прошла неделя»: все правила уже введены, у каждого своя ступень, и всем пора на повторение —
 * так видно режим «как на экзамене» (шаг «что слева и справа» и правило без подписи).
 * В журнал добавляется история за неделю, чтобы экран репетитора не был пустым.
 */
export function fastForwardGrammarDemo() {
  const now = Date.now()
  const stages = [3, 4, 5]
  const s: DemoState = { progress: {}, log: [], recent: {} }
  RULES.forEach((rule, i) => {
    s.progress[rule.id] = { stage: stages[i % stages.length], reps: 4 + i, lapses: i === 0 ? 2 : i, due: now - HOUR, introduced: now - 7 * DAY }
  })
  // история: несколько ответов в день за прошедшую неделю, с типичными ошибками
  const traps: Record<string, string[]> = {
    boundaries: ['comma-splice', 'unpaired', 'comma-splice', 'false-insert', 'adverb-comma', 'run-on'],
    transitions: ['tr-direction', 'tr-example', 'tr-false-turn', 'tr-direction', 'tr-word', 'tr-similar'],
  }
  for (let d = 7; d >= 1; d--) {
    if (d === 4) continue // один пропущенный день
    RULES.forEach((rule, i) => {
      const t = now - d * DAY + i * 60_000
      if (d === 7) s.log.push({ t, rule: rule.id, exercise: 'intro', correct: true, ms: 40_000 })
      const correct = (d + i) % 3 !== 0
      s.log.push({
        t: t + 20_000,
        rule: rule.id,
        exercise: d >= 6 ? 'cued' : 'sat',
        correct,
        ...(!correct && { trap: traps[rule.skill][(d + i) % traps[rule.skill].length] }),
        ...(d < 6 && { structureOk: (d + i) % 4 !== 0 }),
        ms: 25_000,
      })
    })
  }
  save(s)
}

/** То, что репетитор увидел бы в карточке ученика (тот же расчёт, что в grammar_stats). */
export function grammarDemoStats(): GrammarStats {
  const s = load()
  const now = Date.now()
  const since15 = now - 15 * DAY
  const since30 = now - 30 * DAY
  const byDay = new Map<string, GrammarStats['days'][number]>()
  for (const e of s.log) {
    if (e.t < since15) continue
    const day = isoDay(e.t)
    const d = byDay.get(day) ?? { day, reviews: 0, correct: 0, intro: 0, ms: 0 }
    if (e.exercise === 'intro') d.intro += 1
    else {
      d.reviews += 1
      if (e.correct) d.correct += 1
    }
    d.ms += e.ms
    byDay.set(day, d)
  }
  const traps = new Map<string, number>()
  for (const e of s.log) if (e.t >= since30 && e.trap) traps.set(e.trap, (traps.get(e.trap) ?? 0) + 1)
  const structure = s.log.filter((e) => e.t >= since30 && e.structureOk !== undefined)
  const skillOf = new Map(RULES.map((r) => [r.id, r.skill]))
  const steps = new Map<string, { skill: string; total: number; correct: number }>()
  for (const e of structure) {
    const skill = skillOf.get(e.rule) ?? 'boundaries'
    const st = steps.get(skill) ?? { skill, total: 0, correct: 0 }
    st.total += 1
    if (e.structureOk) st.correct += 1
    steps.set(skill, st)
  }
  const progress = Object.values(s.progress)
  return {
    rules_total: RULES.length,
    started: progress.length,
    known: progress.filter((p) => p.stage >= KNOWN_STAGE).length,
    due: progress.filter((p) => p.due <= now).length,
    last_reviewed_at: s.log.length ? new Date(s.log[s.log.length - 1].t).toISOString() : null,
    days: [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day)),
    rules: RULES.map((r) => {
      const p = s.progress[r.id]
      return {
        id: r.id,
        skill: r.skill,
        title: r.title,
        stage: p?.stage ?? null,
        due_at: p ? new Date(p.due).toISOString() : null,
        lapses: p?.lapses ?? null,
        reps: p?.reps ?? null,
      }
    }),
    traps: [...traps.entries()].map(([trap, n]) => ({ trap, n })).sort((a, b) => b.n - a.n),
    structure: { total: structure.length, correct: structure.filter((e) => e.structureOk).length },
    steps: [...steps.values()].sort((a, b) => a.skill.localeCompare(b.skill)),
  }
}
