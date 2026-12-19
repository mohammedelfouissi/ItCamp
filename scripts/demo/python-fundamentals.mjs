/**
 * Parcours de démonstration « Python Fundamentals » : textes, exemples et questions originaux, écrits pour ItCamp.
 * Seules ressources externes : des liens vers la documentation officielle de Python. Aucune vidéo, faute de vidéo
 * dont les droits soient établis. Les exemples dont la sortie est annoncée (`demo`) sont exécutés par
 * `scripts/demo/check.py`, pour qu'aucun résultat affiché ne soit inventé.
 */
const p = (text) => ({ type: 'paragraph', text });
const h = (text, level = 2) => ({ type: 'heading', level, text });
const py = (code, filename) => ({
  type: 'code',
  language: 'python',
  code,
  ...(filename && { filename }),
});
/** Exemple avec sa sortie exacte, vérifiée par check.py. */
const demo = (code, output) => [
  py(code),
  { type: 'code', language: 'text', filename: 'Résultat', code: output },
];
const objectives = (...items) => ({ type: 'objectives', items });
const takeaways = (...items) => ({ type: 'keyTakeaways', items });
const callout = (tone, title, text) => ({ type: 'callout', tone, title, text });
const exercise = (prompt, hints, solution) => ({ type: 'exercise', prompt, hints, solution });
const math = (latex) => ({ type: 'math', latex, display: true });
const table = (caption, header, rows) => ({ type: 'table', caption, header, rows });
const doc = (url, title, description) => ({ type: 'linkCard', url, title, description });
const opts = (...texts) => texts.map((text, i) => ({ id: 'abcdef'[i], text }));

export const taxonomy = {
  domain: {
    name: 'Computer Science',
    slug: 'computer-science',
    description: 'Bases de l’informatique et de la programmation.',
  },
  category: {
    name: 'Programmation',
    slug: 'programmation',
    description: 'Apprendre à écrire des programmes.',
  },
  tags: [
    { name: 'Python', slug: 'python' },
    { name: 'Débutant', slug: 'debutant' },
  ],
};

export const path = {
  title: 'Python Fundamentals',
  slug: 'python-fundamentals',
  description:
    'De la première ligne de code à un petit programme complet : variables, conditions, boucles, fonctions, collections et fichiers. Trois cours à suivre dans l’ordre, en français.',
};

export const courses = [
  {
    slug: 'python-premiers-pas',
    title: 'Python : premiers pas',
    subtitle: 'Variables, conditions et boucles',
    description:
      'Écrire et lire ses premiers programmes Python : ranger des valeurs dans des variables, prendre des décisions et répéter des actions.',
    level: 'BEGINNER',
    estimatedMinutes: 90,
    objectives: [
      'Écrire et exécuter un programme Python',
      'Choisir le type de valeur adapté',
      'Écrire des conditions et des boucles',
    ],
    prerequisites: [
      'Savoir utiliser un ordinateur et un éditeur de texte',
      'Python 3.10 ou plus récent installé',
    ],
    modules: [
      {
        title: 'Valeurs et variables',
        summary: 'Ce qu’un programme manipule.',
        lessons: [
          {
            title: 'Votre premier programme',
            slug: 'premier-programme',
            minutes: 12,
            content: [
              objectives(
                'Exécuter un fichier Python',
                'Afficher un texte',
                'Lire un message d’erreur',
              ),
              p(
                'Un programme Python est un simple fichier texte. L’interpréteur le lit de haut en bas et exécute chaque instruction, l’une après l’autre.',
              ),
              h('Afficher un message'),
              ...demo(
                'print("Bonjour ItCamp")\nprint("2 + 3 =", 2 + 3)',
                'Bonjour ItCamp\n2 + 3 = 5',
              ),
              p(
                '`print` est une **fonction** : elle reçoit des valeurs entre parenthèses et les affiche, séparées par une espace.',
              ),
              h('Lancer un fichier'),
              { type: 'terminal', commands: ['python bonjour.py'], output: 'Bonjour ItCamp' },
              h('Quand Python se plaint'),
              p(
                'Une erreur n’est pas un échec, c’est une information. La **dernière ligne** du message donne le type d’erreur et sa cause ; la ligne juste au-dessus montre l’endroit.',
              ),
              { type: 'code', language: 'text', code: "NameError: name 'pront' is not defined" },
              callout(
                'tip',
                'Réflexe',
                'Lisez le message en commençant par la fin : ici, Python ne connaît pas `pront`, sans doute une faute de frappe pour `print`.',
              ),
              exercise(
                'Écrivez un programme qui affiche votre prénom sur une ligne, puis le résultat de `12 * 12` sur la suivante.',
                ['Il faut deux appels à `print`.'],
                'Un premier `print("Amina")`, puis un second `print(12 * 12)`, qui affiche 144.',
              ),
              takeaways(
                'Un programme s’exécute de haut en bas.',
                '`print` affiche des valeurs.',
                'Un message d’erreur se lit en partant de la fin.',
              ),
              doc(
                'https://docs.python.org/fr/3/tutorial/index.html',
                'Le tutoriel Python',
                'Documentation officielle, en français',
              ),
            ],
          },
          {
            title: 'Variables et types',
            slug: 'variables-et-types',
            minutes: 18,
            content: [
              objectives(
                'Nommer une valeur',
                'Reconnaître les types de base',
                'Convertir une valeur',
              ),
              p(
                'Une **variable** est un nom attaché à une valeur. Le signe `=` ne pose pas une égalité mathématique : il range la valeur de droite sous le nom de gauche.',
              ),
              ...demo(
                'prix = 80\nquantite = 3\ntotal = prix * quantite\nprint(total)\nprix = 100\nprint(total)',
                '240\n240',
              ),
              p(
                'Changer `prix` ensuite ne modifie pas `total` : le calcul a été fait une fois, au moment où Python a lu la ligne.',
              ),
              h('Les types de base'),
              table(
                'Quatre types à connaître',
                ['Type', 'Exemple', 'Usage'],
                [
                  ['`int`', '`42`', 'Nombres entiers'],
                  ['`float`', '`3.5`', 'Nombres à virgule, écrits avec un point'],
                  ['`str`', '`"Rabat"`', 'Texte'],
                  ['`bool`', '`True`', 'Vrai ou faux'],
                ],
              ),
              h('Division'),
              ...demo('print(7 / 2)\nprint(7 // 2)\nprint(7 % 2)', '3.5\n3\n1'),
              p(
                'Pour deux entiers positifs, le quotient `//` et le reste `%` vérifient toujours :',
              ),
              math('a = b \\times q + r \\quad \\text{avec} \\quad 0 \\le r < b'),
              h('Convertir'),
              p(
                'Le clavier fournit toujours du texte. `int("12")` donne le nombre 12, et `str(12)` refait le chemin inverse.',
              ),
              ...demo('age = int("12")\nprint(age + 1)\nprint("12" + "1")', '13\n121'),
              callout(
                'warning',
                'Les nombres à virgule sont approchés',
                'En Python, `0.1 + 0.2 == 0.3` vaut `False`. Pour comparer, vérifiez que l’écart est très petit ; pour de l’argent, comptez en centimes avec des entiers.',
              ),
              exercise(
                'Un film dure 135 minutes. Calculez le nombre d’heures entières et les minutes restantes.',
                ['Une heure compte 60 minutes.', 'Utilisez `//` et `%`.'],
                '`135 // 60` vaut 2 et `135 % 60` vaut 15 : le film dure 2 h 15.',
              ),
              takeaways(
                '`=` range une valeur sous un nom.',
                '`/` donne un `float`, `//` et `%` le quotient et le reste.',
                'Un texte doit être converti avant un calcul.',
              ),
            ],
          },
        ],
      },
      {
        title: 'Décider et répéter',
        summary: 'Le programme réagit et recommence.',
        lessons: [
          {
            title: 'Les conditions',
            slug: 'les-conditions',
            minutes: 15,
            content: [
              objectives('Écrire `if`, `elif`, `else`', 'Combiner des conditions'),
              p(
                'Une condition est une expression qui vaut `True` ou `False`. Le bloc **indenté** sous le `if` n’est exécuté que si elle est vraie.',
              ),
              ...demo(
                'note = 13\nif note >= 16:\n    mention = "très bien"\nelif note >= 12:\n    mention = "assez bien"\nelif note >= 10:\n    mention = "passable"\nelse:\n    mention = "à retravailler"\nprint(mention)',
                'assez bien',
              ),
              p(
                'Python s’arrête à la **première** condition vraie. L’ordre compte donc : si `note >= 10` venait en premier, une note de 18 recevrait « passable ».',
              ),
              h('Combiner'),
              ...demo(
                'age = 20\nmembre = False\nprint(age >= 18 and membre)\nprint(age >= 18 or membre)\nprint(not membre)',
                'False\nTrue\nTrue',
              ),
              callout(
                'danger',
                'Ne pas confondre',
                '`=` range une valeur, `==` compare deux valeurs.',
              ),
              exercise(
                'Une année est bissextile si elle est divisible par 4 mais pas par 100, ou si elle est divisible par 400. Écrivez la condition pour une variable `annee`.',
                [
                  '« Divisible par 4 » s’écrit `annee % 4 == 0`.',
                  'Regroupez la première partie entre parenthèses.',
                ],
                '`(annee % 4 == 0 and annee % 100 != 0) or annee % 400 == 0`. 2024 et 2000 sont bissextiles, 1900 ne l’est pas.',
              ),
              takeaways(
                'L’indentation délimite le bloc.',
                'La première condition vraie l’emporte.',
                '`and`, `or` et `not` combinent des conditions.',
              ),
            ],
          },
          {
            title: 'Les boucles',
            slug: 'les-boucles',
            minutes: 20,
            content: [
              objectives('Répéter avec `for`', 'Répéter avec `while`', 'Accumuler un résultat'),
              h('La boucle for'),
              p(
                '`for` parcourt une suite de valeurs. `range(1, 5)` produit 1, 2, 3 et 4 : la borne de fin est **exclue**.',
              ),
              ...demo(
                'somme = 0\nfor n in range(1, 5):\n    somme = somme + n\nprint(somme)',
                '10',
              ),
              p('Cette boucle calcule la somme des premiers entiers, dont la valeur est connue :'),
              math('\\sum_{k=1}^{n} k = \\frac{n(n+1)}{2}'),
              p(
                'Avec n = 4, la formule donne 4 × 5 / 2 = 10 : la boucle et la formule sont d’accord. Vérifier un programme avec un résultat connu est une excellente habitude.',
              ),
              h('La boucle while'),
              p(
                '`while` recommence tant que sa condition reste vraie. Elle convient quand on ne connaît pas d’avance le nombre de tours.',
              ),
              ...demo(
                'capital = 1000\nannees = 0\nwhile capital < 1200:\n    capital = capital * 1.05\n    annees = annees + 1\nprint(annees)',
                '4',
              ),
              callout(
                'warning',
                'Boucle infinie',
                'Si rien dans le bloc ne fait changer la condition, la boucle ne s’arrête jamais. Interrompez le programme avec Ctrl + C.',
              ),
              exercise(
                'Affichez la table de multiplication de 7, de 7 × 1 à 7 × 10.',
                ['Quelle doit être la borne de fin de `range` pour aller jusqu’à 10 ?'],
                '`for n in range(1, 11):` puis, dans le bloc, `print(7, "x", n, "=", 7 * n)`.',
              ),
              takeaways(
                '`range(a, b)` s’arrête avant `b`.',
                '`for` pour parcourir, `while` pour attendre qu’une condition change.',
                'Une variable mise à jour à chaque tour accumule un résultat.',
              ),
            ],
          },
        ],
      },
    ],
    questions: [
      {
        lesson: 'premier-programme',
        type: 'TRUE_FALSE',
        difficulty: 'EASY',
        prompt: 'Python exécute les instructions d’un fichier de haut en bas.',
        explanation:
          'Sauf conditions, boucles et appels de fonctions, l’ordre d’exécution est l’ordre d’écriture.',
        spec: { correct: true },
      },
      {
        lesson: 'variables-et-types',
        type: 'SINGLE_CHOICE',
        difficulty: 'EASY',
        prompt: 'Que vaut `7 // 2` ?',
        explanation: '`//` donne le quotient entier ; `7 / 2` donnerait 3.5.',
        spec: { options: opts('3.5', '3', '1', '4'), correct: 'b' },
      },
      {
        lesson: 'variables-et-types',
        type: 'MATCHING',
        difficulty: 'EASY',
        prompt: 'Associez chaque valeur à son type.',
        explanation: 'Les guillemets font de "42" un texte.',
        spec: {
          left: opts('42', '"42"', '4.2', 'True'),
          right: [
            { id: 'int', text: 'int' },
            { id: 'str', text: 'str' },
            { id: 'float', text: 'float' },
            { id: 'bool', text: 'bool' },
          ],
          pairs: [
            { left: 'a', right: 'int' },
            { left: 'b', right: 'str' },
            { left: 'c', right: 'float' },
            { left: 'd', right: 'bool' },
          ],
        },
      },
      {
        lesson: 'les-conditions',
        type: 'FILL_BLANKS',
        difficulty: 'MEDIUM',
        prompt: 'Complétez la condition « divisible par 3 ».',
        explanation: 'Un nombre est divisible par 3 quand le reste de sa division par 3 est nul.',
        spec: {
          text: 'if n [[op]] 3 == [[reste]]:',
          blanks: [
            { id: 'op', accepted: ['%'] },
            { id: 'reste', accepted: ['0'] },
          ],
        },
      },
      {
        lesson: 'les-boucles',
        type: 'NUMERIC',
        difficulty: 'MEDIUM',
        prompt: 'Combien de tours fait `for n in range(2, 10):` ?',
        explanation: 'n prend les valeurs 2 à 9, soit 10 − 2 = 8 tours.',
        spec: { value: 8, tolerance: 0 },
      },
    ],
    quiz: {
      title: 'Bilan : premiers pas',
      description: 'Cinq questions sur les valeurs, les conditions et les boucles.',
      passPercent: 60,
    },
    assignment: {
      title: 'Exercice : le juste prix',
      kind: 'EXERCISE',
      instructions:
        'Écrivez un jeu où l’ordinateur choisit un nombre entre 1 et 100 (`random.randint(1, 100)`) et où le joueur propose des valeurs. Après chaque essai, le programme répond « plus grand », « plus petit » ou « gagné », puis affiche le nombre d’essais.\n\nRendez votre fichier `.py` dans une archive, ou le lien d’un dépôt GitHub.',
      rubric: [
        { id: 'jeu', title: 'Le jeu se termine et compte bien les essais', maxPoints: 10 },
        { id: 'lisible', title: 'Noms de variables clairs et code indenté', maxPoints: 5 },
      ],
    },
  },
  {
    slug: 'python-fonctions-collections',
    title: 'Python : fonctions et collections',
    subtitle: 'Organiser son code et ses données',
    description:
      'Découper un programme en fonctions, puis ranger plusieurs valeurs dans des listes et des dictionnaires.',
    level: 'BEGINNER',
    estimatedMinutes: 100,
    objectives: [
      'Écrire et réutiliser des fonctions',
      'Choisir entre liste et dictionnaire',
      'Parcourir et filtrer des données',
    ],
    prerequisites: [
      'Avoir suivi « Python : premiers pas » ou connaître variables, conditions et boucles',
    ],
    modules: [
      {
        title: 'Les fonctions',
        summary: 'Donner un nom à un calcul.',
        lessons: [
          {
            title: 'Écrire une fonction',
            slug: 'ecrire-une-fonction',
            minutes: 18,
            content: [
              objectives('Définir une fonction', 'Distinguer `return` et `print`'),
              p(
                'Une fonction regroupe des instructions sous un nom. On l’écrit une fois, on l’utilise autant de fois que nécessaire.',
              ),
              ...demo(
                'def aire_rectangle(largeur, hauteur):\n    return largeur * hauteur\n\nprint(aire_rectangle(4, 3))\nprint(aire_rectangle(10, 2) + 1)',
                '12\n21',
              ),
              p(
                '`largeur` et `hauteur` sont les **paramètres**. `return` renvoie le résultat à l’endroit de l’appel, où il peut servir dans un autre calcul.',
              ),
              callout(
                'danger',
                'return n’est pas print',
                'Une fonction qui affiche son résultat sans le renvoyer donne `None` : impossible de le réutiliser.',
              ),
              h('Valeur par défaut'),
              ...demo(
                'def prix_ttc(prix_ht, taux=20):\n    return prix_ht * (100 + taux) / 100\n\nprint(prix_ttc(50))\nprint(prix_ttc(50, taux=10))',
                '60.0\n55.0',
              ),
              math('P_{TTC} = P_{HT} \\times \\left(1 + \\frac{t}{100}\\right)'),
              exercise(
                'Écrivez `moyenne(a, b, c)`, qui renvoie la moyenne de trois nombres.',
                ['Attention à la priorité de la division.'],
                '`return (a + b + c) / 3`. Sans les parenthèses, seul `c` serait divisé.',
              ),
              takeaways(
                '`def` définit, les parenthèses appellent.',
                '`return` renvoie, `print` affiche.',
                'Un paramètre peut avoir une valeur par défaut.',
              ),
            ],
          },
          {
            title: 'Portée et erreurs',
            slug: 'portee-et-erreurs',
            minutes: 15,
            content: [
              objectives('Comprendre les variables locales', 'Traiter une erreur prévisible'),
              p(
                'Une variable créée dans une fonction est **locale** : elle disparaît à la fin de l’appel et ne modifie pas une variable du même nom à l’extérieur.',
              ),
              ...demo(
                'total = 5\n\ndef doubler(n):\n    total = n * 2\n    return total\n\nprint(doubler(10))\nprint(total)',
                '20\n5',
              ),
              h('Gérer une erreur'),
              ...demo(
                'def lire_entier(texte):\n    try:\n        return int(texte)\n    except ValueError:\n        return None\n\nprint(lire_entier("31"))\nprint(lire_entier("trente"))',
                '31\nNone',
              ),
              callout(
                'tip',
                'Attrapez l’erreur précise',
                'Écrivez `except ValueError:` et non `except:` seul, qui cacherait aussi vos fautes de programmation.',
              ),
              exercise(
                'Écrivez `diviser(a, b)`, qui renvoie `None` quand `b` vaut zéro.',
                [
                  'Une condition suffit, sans `try`.',
                  'L’erreur correspondante s’appelle `ZeroDivisionError`.',
                ],
                '`if b == 0: return None`, puis `return a / b`. La version avec `try` et `except ZeroDivisionError` convient aussi.',
              ),
              takeaways(
                'Les variables d’une fonction lui appartiennent.',
                '`try` et `except` traitent une erreur attendue.',
              ),
              doc(
                'https://docs.python.org/fr/3/tutorial/errors.html',
                'Erreurs et exceptions',
                'Documentation officielle, en français',
              ),
            ],
          },
        ],
      },
      {
        title: 'Les collections',
        summary: 'Ranger plusieurs valeurs.',
        lessons: [
          {
            title: 'Les listes',
            slug: 'les-listes',
            minutes: 20,
            content: [
              objectives(
                'Créer et modifier une liste',
                'Parcourir une liste',
                'Construire une liste filtrée',
              ),
              p(
                'Une liste garde des valeurs **dans l’ordre** et peut être modifiée. Les positions commencent à **0**.',
              ),
              ...demo(
                'villes = ["Fès", "Rabat", "Agadir"]\nvilles.append("Oujda")\nprint(villes[0])\nprint(villes[-1])\nprint(len(villes))\nprint(villes[1:3])',
                "Fès\nOujda\n4\n['Rabat', 'Agadir']",
              ),
              h('Filtrer'),
              ...demo(
                'notes = [8, 15, 11, 19]\nreussies = [n for n in notes if n >= 10]\nprint(reussies)\nprint(sum(notes) / len(notes))',
                '[15, 11, 19]\n13.25',
              ),
              p('La moyenne suit la formule habituelle :'),
              math('\\bar{x} = \\frac{1}{n} \\sum_{i=1}^{n} x_i'),
              callout(
                'warning',
                'Deux noms, une seule liste',
                '`b = a` ne copie pas la liste : les deux noms désignent la même. Utilisez `b = a.copy()` pour une copie.',
              ),
              exercise(
                'À partir de `mots = ["if", "while", "for", "return"]`, construisez la liste des mots de plus de 3 lettres.',
                ['`len(mot)` donne le nombre de lettres.'],
                '`[mot for mot in mots if len(mot) > 3]` donne `["while", "return"]`.',
              ),
              takeaways(
                'La première position est 0, la dernière −1.',
                '`append` ajoute à la fin.',
                'Une liste en compréhension filtre et transforme.',
              ),
            ],
          },
          {
            title: 'Les dictionnaires',
            slug: 'les-dictionnaires',
            minutes: 18,
            content: [
              objectives('Associer une clé à une valeur', 'Compter avec un dictionnaire'),
              p(
                'Un dictionnaire retrouve une valeur à partir d’une **clé**, comme un mot dans un lexique. Choisissez-le quand la question est « quelle est la valeur de… ? » plutôt que « quel est le énième ? ».',
              ),
              ...demo(
                'stock = {"stylos": 12, "cahiers": 5}\nstock["gommes"] = 7\nprint(stock["stylos"])\nprint(stock.get("règles", 0))\nfor article, nombre in stock.items():\n    print(article, nombre)',
                '12\n0\nstylos 12\ncahiers 5\ngommes 7',
              ),
              p(
                '`stock["règles"]` provoquerait une `KeyError` ; `get` renvoie la valeur de secours à la place.',
              ),
              h('Compter'),
              ...demo(
                'compte = {}\nfor lettre in "banane":\n    compte[lettre] = compte.get(lettre, 0) + 1\nprint(compte)',
                "{'b': 1, 'a': 2, 'n': 2, 'e': 1}",
              ),
              table(
                'Liste ou dictionnaire ?',
                ['Besoin', 'Structure'],
                [
                  ['Garder un ordre, parcourir tout', 'Liste'],
                  ['Retrouver par un nom ou un identifiant', 'Dictionnaire'],
                ],
              ),
              exercise(
                'À partir de `{"Sara": 14, "Ali": 9}`, affichez les prénoms dont la note atteint 10.',
                ['Parcourez le dictionnaire avec `.items()`.'],
                '`for prenom, note in notes.items():` puis `if note >= 10: print(prenom)` : seul Sara s’affiche.',
              ),
              takeaways(
                'Une clé mène à une valeur.',
                '`get` évite une erreur quand la clé manque.',
              ),
              doc(
                'https://docs.python.org/fr/3/tutorial/datastructures.html',
                'Structures de données',
                'Documentation officielle, en français',
              ),
            ],
          },
        ],
      },
    ],
    questions: [
      {
        lesson: 'ecrire-une-fonction',
        type: 'SINGLE_CHOICE',
        difficulty: 'MEDIUM',
        prompt: 'Que renvoie une fonction sans instruction `return` ?',
        explanation: 'Python renvoie `None` quand rien n’est renvoyé explicitement.',
        spec: { options: opts('0', 'None', 'Une erreur', 'Le dernier affichage'), correct: 'b' },
      },
      {
        lesson: 'portee-et-erreurs',
        type: 'TRUE_FALSE',
        difficulty: 'MEDIUM',
        prompt:
          'Donner une valeur à `x` dans une fonction change toujours la variable `x` définie en dehors.',
        explanation: 'La variable de la fonction est locale.',
        spec: { correct: false },
      },
      {
        lesson: 'les-listes',
        type: 'MULTIPLE_CHOICE',
        difficulty: 'MEDIUM',
        prompt: 'Avec `l = [10, 20, 30]`, quelles expressions valent 30 ?',
        explanation: 'Les positions vont de 0 à 2, et −1 désigne la dernière.',
        spec: { options: opts('l[2]', 'l[3]', 'l[-1]', 'l[len(l)]'), correct: ['a', 'c'] },
      },
      {
        lesson: 'les-listes',
        type: 'ORDERING',
        difficulty: 'MEDIUM',
        prompt: 'Remettez dans l’ordre les étapes du calcul d’une moyenne avec une boucle.',
        explanation: 'On prépare l’accumulateur avant la boucle et on divise après.',
        spec: {
          items: opts(
            'Mettre la somme à 0',
            'Parcourir la liste',
            'Ajouter chaque valeur à la somme',
            'Diviser la somme par le nombre de valeurs',
          ),
        },
      },
      {
        lesson: 'les-dictionnaires',
        type: 'SHORT_ANSWER',
        difficulty: 'EASY',
        prompt:
          'Quelle méthode de dictionnaire renvoie une valeur de secours quand la clé manque ?',
        explanation: '`stock.get("règles", 0)` renvoie 0 si la clé est absente.',
        spec: { accepted: ['get', '.get', 'get()', '.get()'] },
      },
    ],
    quiz: {
      title: 'Bilan : fonctions et collections',
      description: 'Cinq questions pour vérifier l’essentiel.',
      passPercent: 60,
    },
    assignment: {
      title: 'Exercice : carnet de notes',
      kind: 'EXERCISE',
      instructions:
        'Écrivez trois fonctions qui travaillent sur un dictionnaire `{prénom: [notes]}` : `ajouter_note(carnet, prenom, note)`, `moyenne(carnet, prenom)` et `classement(carnet)`, qui renvoie les prénoms du meilleur au moins bon.\n\nUne note hors de 0 à 20 doit être refusée avec une `ValueError`.',
      rubric: [
        {
          id: 'resultats',
          title: 'Les trois fonctions donnent des résultats corrects',
          maxPoints: 12,
        },
        { id: 'erreurs', title: 'Les notes invalides sont refusées', maxPoints: 4 },
        { id: 'clarte', title: 'Code clair et découpé', maxPoints: 4 },
      ],
    },
  },
  {
    slug: 'python-projet-fichiers',
    title: 'Python : fichiers et mini-projet',
    subtitle: 'Construire un programme complet',
    description:
      'Lire et écrire des fichiers, puis assembler toutes les notions du parcours dans un suivi de dépenses.',
    level: 'INTERMEDIATE',
    estimatedMinutes: 110,
    objectives: [
      'Lire et écrire un fichier texte et CSV',
      'Découper un projet en étapes',
      'Vérifier son code avec des tests',
    ],
    prerequisites: [
      'Avoir suivi « Python : fonctions et collections » ou connaître fonctions, listes et dictionnaires',
    ],
    modules: [
      {
        title: 'Les fichiers',
        summary: 'Garder des données après la fin du programme.',
        lessons: [
          {
            title: 'Lire et écrire du texte',
            slug: 'lire-et-ecrire',
            minutes: 15,
            content: [
              objectives('Ouvrir un fichier sans l’oublier ouvert', 'Choisir le bon mode'),
              p(
                'Le bloc `with` ferme le fichier tout seul à la sortie, même si une erreur survient au milieu.',
              ),
              ...demo(
                'with open("journal.txt", "w", encoding="utf-8") as fichier:\n    fichier.write("lundi\\n")\n    fichier.write("mardi\\n")\n\nwith open("journal.txt", encoding="utf-8") as fichier:\n    for ligne in fichier:\n        print(ligne.strip())',
                'lundi\nmardi',
              ),
              table(
                'Modes d’ouverture',
                ['Mode', 'Effet'],
                [
                  ['`"r"`', 'Lire (mode par défaut)'],
                  ['`"w"`', 'Écrire en **effaçant** le contenu existant'],
                  ['`"a"`', 'Ajouter à la fin'],
                ],
              ),
              callout(
                'danger',
                'Le mode "w" efface',
                'Ouvrir un fichier existant en `"w"` le vide aussitôt, avant même la première écriture.',
              ),
              callout(
                'info',
                'Toujours préciser l’encodage',
                'Sans `encoding="utf-8"`, les accents peuvent être mal lus d’un ordinateur à l’autre.',
              ),
              exercise(
                'Écrivez une fonction qui compte les lignes non vides d’un fichier.',
                ['`ligne.strip()` vaut une chaîne vide pour une ligne blanche.'],
                'Ouvrez le fichier avec `with`, puis renvoyez `sum(1 for ligne in fichier if ligne.strip())`.',
              ),
              takeaways(
                '`with` ferme le fichier pour vous.',
                '`"w"` remplace, `"a"` ajoute.',
                'Précisez `encoding="utf-8"`.',
              ),
            ],
          },
          {
            title: 'Les données CSV',
            slug: 'donnees-csv',
            minutes: 15,
            content: [
              objectives(
                'Lire un CSV avec le module standard',
                'Convertir les colonnes numériques',
              ),
              p(
                'Un fichier CSV est un tableau en texte : une ligne par enregistrement, des colonnes séparées par des virgules. Le module standard `csv` gère les cas difficiles, comme une virgule à l’intérieur d’un texte.',
              ),
              ...demo(
                'import csv\nimport io\n\ntexte = """date,libelle,montant\n2026-01-03,"Livres, cahiers",120\n2026-01-05,Bus,8\n"""\ntotal = 0\nfor ligne in csv.DictReader(io.StringIO(texte)):\n    total = total + int(ligne["montant"])\n    print(ligne["libelle"])\nprint(total)',
                'Livres, cahiers\nBus\n128',
              ),
              p(
                '`io.StringIO` sert ici à simuler un fichier. Avec un vrai fichier, passez l’objet obtenu par `open("depenses.csv", encoding="utf-8", newline="")`.',
              ),
              callout(
                'warning',
                'Tout est texte',
                'Le module `csv` renvoie des chaînes : convertissez les montants avant de les additionner.',
              ),
              exercise(
                'Modifiez l’exemple pour n’additionner que les dépenses supérieures à 10.',
                ['Convertissez d’abord le montant, puis testez-le.'],
                '`montant = int(ligne["montant"])`, puis `if montant > 10: total = total + montant`. Le total devient 120.',
              ),
              takeaways(
                '`csv.DictReader` donne un dictionnaire par ligne.',
                'Les valeurs lues sont des textes.',
              ),
              doc(
                'https://docs.python.org/fr/3/library/csv.html',
                'Le module csv',
                'Documentation officielle',
              ),
            ],
          },
        ],
      },
      {
        title: 'Mini-projet',
        summary: 'Un suivi de dépenses, étape par étape.',
        lessons: [
          {
            title: 'Construire le suivi de dépenses',
            slug: 'suivi-de-depenses',
            minutes: 30,
            content: [
              objectives('Découper un problème', 'Assembler fonctions, dictionnaires et fichiers'),
              p(
                'Objectif : à partir d’un fichier de dépenses, afficher le total de chaque catégorie, de la plus coûteuse à la moins coûteuse.',
              ),
              {
                type: 'steps',
                steps: [
                  { title: 'Lire', text: 'Transformer le fichier en liste de dictionnaires.' },
                  { title: 'Calculer', text: 'Additionner les montants par catégorie.' },
                  { title: 'Présenter', text: 'Trier puis afficher.' },
                ],
              },
              { type: 'fileTree', tree: 'depenses/\n  depenses.csv\n  suivi.py\n  test_suivi.py' },
              h('Le calcul, séparé de l’affichage'),
              ...demo(
                'def total_par_categorie(depenses):\n    totaux = {}\n    for depense in depenses:\n        categorie = depense["categorie"]\n        totaux[categorie] = totaux.get(categorie, 0) + depense["montant"]\n    return totaux\n\ndef classer(totaux):\n    return sorted(totaux.items(), key=lambda paire: paire[1], reverse=True)\n\ndepenses = [\n    {"categorie": "transport", "montant": 8},\n    {"categorie": "études", "montant": 120},\n    {"categorie": "transport", "montant": 15},\n]\nfor categorie, montant in classer(total_par_categorie(depenses)):\n    print(f"{categorie} : {montant} DH")',
                'études : 120 DH\ntransport : 23 DH',
              ),
              callout(
                'tip',
                'Pourquoi séparer ?',
                'Une fonction qui calcule sans rien afficher se teste en une ligne et se réutilise ailleurs, par exemple dans une page web.',
              ),
              exercise(
                'Ajoutez la part de chaque catégorie en pourcentage du total.',
                ['Le total général est `sum(totaux.values())`.'],
                '`part = 100 * montant / sum(totaux.values())`. Ici, les études représentent environ 84 % des dépenses (120 sur 143).',
              ),
              takeaways(
                'Lire, calculer, présenter : trois responsabilités.',
                '`sorted` avec `key` trie selon le critère choisi.',
              ),
            ],
          },
          {
            title: 'Tester son programme',
            slug: 'tester-son-programme',
            minutes: 15,
            content: [
              objectives('Écrire un test simple', 'Penser aux cas limites'),
              p(
                'Un test compare le résultat obtenu au résultat attendu. `assert` ne dit rien quand tout va bien et lève une `AssertionError` sinon.',
              ),
              ...demo(
                'def moyenne(valeurs):\n    if not valeurs:\n        return None\n    return sum(valeurs) / len(valeurs)\n\nassert moyenne([10, 20]) == 15\nassert moyenne([7]) == 7\nassert moyenne([]) is None\nprint("Tous les tests passent")',
                'Tous les tests passent',
              ),
              p(
                'Le troisième test couvre un **cas limite** : sans la condition, une liste vide provoquerait une division par zéro.',
              ),
              {
                type: 'checklist',
                items: [
                  'Un cas ordinaire',
                  'Une seule valeur',
                  'Aucune valeur',
                  'Une valeur invalide',
                ],
              },
              exercise(
                'Écrivez deux tests pour `total_par_categorie` : une liste vide, et deux dépenses de la même catégorie.',
                ['Que doit renvoyer la fonction quand il n’y a aucune dépense ?'],
                '`assert total_par_categorie([]) == {}`, puis un test où deux montants, par exemple 8 et 15, donnent 23.',
              ),
              takeaways(
                'Un test écrit l’attendu noir sur blanc.',
                'Les cas limites révèlent la plupart des erreurs.',
              ),
              doc(
                'https://docs.python.org/fr/3/library/unittest.html',
                'Le module unittest',
                'Documentation officielle',
              ),
            ],
          },
        ],
      },
    ],
    questions: [
      {
        lesson: 'lire-et-ecrire',
        type: 'SINGLE_CHOICE',
        difficulty: 'EASY',
        prompt: 'Quel mode ajoute à la fin d’un fichier sans effacer son contenu ?',
        explanation: '`"a"` vient de l’anglais *append*, ajouter.',
        spec: { options: opts('"r"', '"w"', '"a"'), correct: 'c' },
      },
      {
        lesson: 'donnees-csv',
        type: 'TRUE_FALSE',
        difficulty: 'EASY',
        prompt: '`csv.DictReader` convertit automatiquement les montants en nombres.',
        explanation: 'Toutes les valeurs lues sont des textes.',
        spec: { correct: false },
      },
      {
        lesson: 'suivi-de-depenses',
        type: 'NUMERIC',
        difficulty: 'MEDIUM',
        prompt:
          'Dépenses : transport 8, études 120, transport 15. Quel est le total de la catégorie transport ?',
        explanation: '8 + 15 = 23.',
        spec: { value: 23, tolerance: 0, unit: 'DH' },
      },
      {
        lesson: 'tester-son-programme',
        type: 'MULTIPLE_CHOICE',
        difficulty: 'MEDIUM',
        prompt: 'Quels cas méritent un test pour une fonction `moyenne(valeurs)` ?',
        explanation:
          'Le cas ordinaire et les cas limites ; la couleur du terminal n’a aucun effet sur le calcul.',
        spec: {
          options: opts(
            'Une liste vide',
            'Une seule valeur',
            'La couleur du terminal',
            'Plusieurs valeurs',
          ),
          correct: ['a', 'b', 'd'],
        },
      },
    ],
    quiz: {
      title: 'Bilan : fichiers et projet',
      description: 'Quatre questions avant le projet final.',
      passPercent: 50,
    },
    assignment: {
      title: 'Projet : suivi de dépenses',
      kind: 'PATH_PROJECT',
      instructions:
        'Réalisez le suivi de dépenses de la leçon, à partir d’un vrai fichier `depenses.csv` (colonnes `date`, `categorie`, `montant`).\n\nAttendu : le total par catégorie trié, un message clair si le fichier est absent, au moins trois tests, et un court `README` expliquant comment lancer le programme.\n\nN’utilisez que des dépenses inventées.',
      rubric: [
        { id: 'calcul', title: 'Totaux corrects et triés', maxPoints: 8 },
        { id: 'robuste', title: 'Fichier absent ou ligne invalide traités', maxPoints: 5 },
        { id: 'tests', title: 'Tests utiles', maxPoints: 4 },
        { id: 'doc', title: 'README clair', maxPoints: 3 },
      ],
    },
  },
];

export const flashcards = {
  name: 'Python : l’essentiel',
  description: 'Les notions à retenir du parcours Python Fundamentals.',
  courseSlug: 'python-premiers-pas',
  cards: [
    ['Que donne `7 % 2` ?', '1, le reste de la division de 7 par 2.'],
    [
      'Différence entre `=` et `==` ?',
      '`=` range une valeur sous un nom ; `==` compare deux valeurs.',
    ],
    ['Quelles valeurs produit `range(1, 4)` ?', '1, 2 et 3 : la borne de fin est exclue.'],
    ['Que renvoie une fonction sans `return` ?', '`None`.'],
    ['Position du premier élément d’une liste ?', '0. Le dernier est à la position −1.'],
    [
      'Comment copier une liste `a` ?',
      '`a.copy()` ; `b = a` donne seulement un second nom à la même liste.',
    ],
    [
      'À quoi sert `d.get(cle, 0)` ?',
      'À obtenir la valeur de la clé, ou 0 si elle manque, sans erreur.',
    ],
    [
      'Pourquoi ouvrir un fichier avec `with` ?',
      'Il est fermé automatiquement, même en cas d’erreur.',
    ],
    ['Effet du mode `"w"` sur un fichier existant ?', 'Son contenu est effacé dès l’ouverture.'],
    [
      'Que fait `assert condition` ?',
      'Rien si la condition est vraie ; sinon, lève `AssertionError`.',
    ],
  ],
};
