import { createHash } from 'node:crypto';

// Public CDB Projects catalogue snapshot, 2026-12-07. Prices are TTC in euro cents.
const catalogue = [
  [
    "ultimate-guide-stress-free-christmas",
    "Le Guide ultime pour un Noël sans stress",
    699,
    "eur",
    "txcd_10302000"
  ],
  [
    "the-bible-explained-a-complete-guide-to-the-66-books",
    "La Bible expliquée : guide complet des 66 livres",
    699,
    "eur",
    "txcd_10302000"
  ],
  [
    "walking-with-jesus-through-lent-46-day-devotional-ash-wednesday-resurrection-sunday",
    "Marcher avec Jésus pendant le Carême : dévotionnel de 46 jours, du mercredi des Cendres au dimanche de la Résurrection",
    599,
    "eur",
    "txcd_10302000"
  ],
  [
    "digitals-planners-journals-canva-templates",
    "Digitals Planners & Journals (Canva Templates)",
    3999,
    "eur",
    "txcd_10503000"
  ],
  [
    "faceless-marketing-faceless-instagram-ebook-template",
    "Faceless Marketing & Faceless Instagram eBook and Template",
    1499,
    "eur",
    "txcd_10000000"
  ],
  [
    "marketing-sans-visage-faceless-instagram-ebook-template-fr",
    "Marketing Sans Visage & Faceless Instagram eBook and Template",
    1499,
    "eur",
    "txcd_10000000"
  ],
  [
    "the-art-of-the-first-date-masterclass-guide",
    "L’Art du Premier Rendez-vous : Le Guide Masterclass",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "the-resonance-blueprint",
    "The Resonance Blueprint",
    999,
    "eur",
    "txcd_10302000"
  ],
  [
    "cdl-master-library-400000-digital-products",
    "CDL Master Library: 400,000+ Digital Products",
    499,
    "eur",
    "txcd_10000000"
  ],
  [
    "the-ultimate-junior-explorer-collection",
    "The Ultimate Junior Explorer Collection",
    2499,
    "eur",
    "txcd_10000000"
  ],
  [
    "the-power-of-affirmative-prayer-complete-guide-co-creating-reality",
    "La Puissance de la Prière Affirmative / Guide Complet pour Cocréer sa Réalité",
    999,
    "eur",
    "txcd_10302000"
  ],
  [
    "the-ai-marketing-edge",
    "L’AVANTAGE DU MARKETING PAR L’IA",
    1499,
    "eur",
    "txcd_10302000"
  ],
  [
    "michael-jackson-songs-context-truth",
    "MICHAEL JACKSON / Songs, Context, Truth",
    2499,
    "eur",
    "txcd_10302000"
  ],
  [
    "the-ai-marketing-edge-bundle",
    "The AI Marketing Edge Bundle",
    2499,
    "eur",
    "txcd_10000000"
  ],
  [
    "the-chefs-method",
    "La Méthode du Chef",
    1499,
    "eur",
    "txcd_10302000"
  ],
  [
    "the-thanksgiving-method",
    "La Méthode Thanksgiving",
    1699,
    "eur",
    "txcd_10302000"
  ],
  [
    "vacation-planner-pro-digital-excel",
    "Organisateur de Voyage Pro",
    1079,
    "eur",
    "txcd_10503000"
  ],
  [
    "beauty-business-studio-complete-template-collection",
    "Beauty Business Studio — Collection complète de templates pour les professionnels de la beauté",
    9900,
    "eur",
    "txcd_10503000"
  ],
  [
    "beauty-instagram-kit-160-templates-fr-en",
    "Beauty Instagram Kit : 160 templates personnalisables pour les professionnels de la beauté (FR/EN)",
    2399,
    "eur",
    "txcd_10503000"
  ],
  [
    "beauty-academy-workbook-template-bundle",
    "Pack de templates de formation pour académie de beauté",
    1920,
    "eur",
    "txcd_10503000"
  ],
  [
    "beauty-business-templates-bundle-150",
    "Beauty Business Studio : 150 modèles modifiables",
    1680,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4633981573",
    "Christmas Sale Campaign Kit – Modèles Canva de Noël pour boutique",
    960,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4633927809",
    "Christmas Branding Kit — Étiquettes de bougies de Noël et identité visuelle, modèles Canva",
    1079,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4633863816",
    "Kit marketing de Noël pour boutique, templates Canva modifiables français et anglais",
    588,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4467969354",
    "The Ultimate Digital Empire Vault – 400,000+ PLR & MRR Assets",
    576,
    "eur",
    "txcd_10000000"
  ],
  [
    "etsy-4479266755",
    "Weekly Wellness Tracker – Printable PDF for Points & Meal Planning | Weight Watchers® Compatible",
    108,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4626092201",
    "Kit Création Entreprise | Fiches de Vision, Compétences & Idées Business | Template Planner Entrepreneur | Modèles Modifiables PowerPoint",
    840,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4542956167",
    "Video Marketing Guide Digital Download | Business Marketing Strategy Ebook | Video Content Creation Tips | Modern Marketer PDF",
    359,
    "eur",
    "txcd_10302000"
  ],
  [
    "etsy-4624836019",
    "Beauty Booking Policy Template | Salon Client Guide & Cancellation Policy | Esthetician Lash Brow Nail Studio Welcome Kit | Editable Canva",
    1320,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4467531808",
    "Le coffre-fort ultime de l'empire numérique - Plus de 400 000 Produits Digitaux (PLR et MRR)",
    959,
    "eur",
    "txcd_10000000"
  ],
  [
    "etsy-4467528404",
    "L'Art du Premier Date",
    1079,
    "eur",
    "txcd_10302000"
  ],
  [
    "etsy-4467516257",
    "The Resonance Blueprint: A Masterclass in Somatic Pleasure & Modern Intimacy",
    3240,
    "eur",
    "txcd_10302000"
  ],
  [
    "etsy-4467518386",
    "Faceless Instagram Masterclass + Templates",
    1799,
    "eur",
    "txcd_10000000"
  ],
  [
    "etsy-4467515140",
    "The Complete Spiritual & Manifestation Journal Bundle (30+ Printables)",
    959,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4521317929",
    "Create In Me – 40-Day Spiritual Transformation System | Lent Devotional, Prayer Journal, Surrender Workbook | Digital PDF",
    119,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4517829497",
    "The Travel Companion – Digital Ebook | 100 Travel Tips for Planning, Packing, Hotels & Safety",
    343,
    "eur",
    "txcd_10302000"
  ],
  [
    "etsy-4512199632",
    "Funeral & Memorial Planning Guide | End of Life Organizer | Digital PDF | Estate and Final Wishes Workbook",
    198,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4573812695",
    "French Speaking Practice Guide | Learn to Speak French Without Freezing | Adult French Conversation Workbook | Digital Download PDF",
    1439,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4569454342",
    "Online Business Startup Guide PDF, Email Marketing System for Beginners, Digital Product Planner",
    839,
    "eur",
    "txcd_10503000"
  ],
  [
    "apple-books-6838908579",
    "Noël, simplifié : un plan de 30 jours pour les dépenses de vacances, l'hébergement et les traditions",
    899,
    "eur",
    "txcd_10302000"
  ],
  [
    "apple-books-6838911853",
    "Christmas, Simplified: A 30-Day Plan for Holiday Spending, Hosting and Traditions",
    899,
    "eur",
    "txcd_10302000"
  ],
  [
    "etsy-4556776979",
    "AI Marketing Tracker Workbook, Digital Planner, 90-Day Business Planner, Marketing Analytics",
    599,
    "eur",
    "txcd_10000000"
  ],
  [
    "etsy-4556772568",
    "Marketing Planner AI System | Complete EDGEWORK Toolkit | 10 Files | Digital Marketing",
    1199,
    "eur",
    "txcd_10000000"
  ],
  [
    "etsy-4556212319",
    "Faith Entrepreneur Ideas | Bible-Based Business Concepts | Premium Product Strategies | Faith Economy Toolkit",
    1199,
    "eur",
    "txcd_10302000"
  ],
  [
    "etsy-4556217542",
    "Bible Companion Guide | Scripture Study Resource | 66 Books Explained | Biblical Scholarship | Modern Bible Reading",
    959,
    "eur",
    "txcd_10302000"
  ],
  [
    "etsy-4556209108",
    "Pastoral Competency Assessment | Biblical Literacy Test | Theological Reasoning | Ministry Development Tool",
    359,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4556205590",
    "Strategic Transformation Roadmap | Executive Leadership Framework | AI Governance Model | Business Strategy",
    599,
    "eur",
    "txcd_10302000"
  ],
  [
    "etsy-4556013869",
    "Bible Overview Study Deck | 66 Books Framework | Scripture Reading Guide | Biblical Storyline Tool",
    1199,
    "eur",
    "txcd_10302000"
  ],
  [
    "etsy-4555999487",
    "AI Prompt System for Church Leaders | Christian Ministry Tool | Sermon Writing Prompts | Worship Planning Guide",
    1799,
    "eur",
    "txcd_10302000"
  ],
  [
    "etsy-4555903023",
    "Bible Study SOP System, Ministry Operations Handbook, Hermeneutics Guide, Christian Leadership Printable",
    1799,
    "eur",
    "txcd_10302000"
  ],
  [
    "etsy-4555877747",
    "The Bible, The Method, The Skill: A Three-Part System for Reading, Understanding, and Applying Scripture",
    1559,
    "eur",
    "txcd_10000000"
  ],
  [
    "etsy-4555870638",
    "Bible Study Operating System, 66 Book Engagement Checklist, Scripture Study Planner, Christian Printable",
    599,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4555858270",
    "Bible Reading Tracker Journal, Scripture Study Planner, Christian Devotional Printable, 66 Books",
    1559,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4575801449",
    "Bible Study Guide | Q&A Companion to the 66 Books | Bible Questions Answered | Digital Download PDF | Christian Study Resource",
    599,
    "eur",
    "txcd_10302000"
  ],
  [
    "etsy-4568038770",
    "Bible Study Guide Manual, Operating System for Scripture, Christian Ministry Resource, Digital PDF for Pastors",
    599,
    "eur",
    "txcd_10302000"
  ],
  [
    "etsy-4567219720",
    "Bible Study Guide Bundle, 66 Books Scripture Mastery Handbook, Christian Bible Reference Digital Download",
    599,
    "eur",
    "txcd_10302000"
  ],
  [
    "etsy-4561114970",
    "AI Marketing Complete Library | Strategy + Procedures + Guidebook + ROI Calculator",
    1199,
    "eur",
    "txcd_10000000"
  ],
  [
    "etsy-4561108822",
    "AI Marketing Complete Library | Strategy + Procedures + ROI Calculator | 343 Pages + Templates",
    959,
    "eur",
    "txcd_10000000"
  ],
  [
    "etsy-4561070649",
    "AI Marketing Complete Library | Strategy + Handbook + ROI Calculator Excel | 147 Pages + Templates",
    599,
    "eur",
    "txcd_10000000"
  ],
  [
    "etsy-4561064631",
    "AI Marketing Strategy Framework | ROI Calculator Excel | 90-Day CMO Action Plan",
    959,
    "eur",
    "txcd_10000000"
  ],
  [
    "etsy-4561057643",
    "AI Marketing Strategy Framework | 90-Day Executive Action Plan | CMO Digital Transformation Guide",
    959,
    "eur",
    "txcd_10000000"
  ],
  [
    "etsy-4561074930",
    "AI Marketing Toolkit: 260 Digital Cards for Generative AI & SEO Strategy",
    959,
    "eur",
    "txcd_10000000"
  ],
  [
    "etsy-4479121975",
    "The Complete AI Marketing & SEO Mastery Bundle | 4 Guide Set for Modern Marketers",
    119,
    "eur",
    "txcd_10302000"
  ],
  [
    "etsy-4569411589",
    "Content Marketing Guide | Viral Content Strategy Workbook | Marketing Blueprint PDF",
    959,
    "eur",
    "txcd_10302000"
  ],
  [
    "etsy-4556210697",
    "Bible Study Toolkit | 66 Books System | Scripture Framework | Biblical Literacy | Teaching Resource",
    1079,
    "eur",
    "txcd_10302000"
  ],
  [
    "etsy-4556203420",
    "Christian Planner | Bible Reading Plan | Intentional Living | Scripture Through the Year | Faith Planner",
    599,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4561127334",
    "AI Marketing Quick Start Guide for Small Business Owners | Content System",
    599,
    "eur",
    "txcd_10302000"
  ],
  [
    "etsy-4556004965",
    "Rituals Book | Intentional Living Guide | Daily Routine System | Productivity Self-Help | Behavioral Science",
    599,
    "eur",
    "txcd_10302000"
  ],
  [
    "etsy-4617045137",
    "Guide marketing IA 2026 | Procédures checklists templates | Marketing digital | Conformité AI Act",
    720,
    "eur",
    "txcd_10302000"
  ],
  [
    "etsy-4554772054",
    "The Scripture Compass: 66-Book Bible Workbook & Guided Journey for Spiritual Seekers",
    600,
    "eur",
    "txcd_10302000"
  ],
  [
    "etsy-4555850648",
    "Bible Study Workbook, 66 Books Guide, Christian Printable Planner, Scripture Study Tools",
    599,
    "eur",
    "txcd_10302000"
  ],
  [
    "etsy-4555854693",
    "Bible Study Cheat Sheet, 66 Books Guide, Printable Scripture Reference, Christian Study Tool",
    599,
    "eur",
    "txcd_10302000"
  ],
  [
    "etsy-4623098079",
    "Beauty Price List Template Bundle, 100 Editable Salon Menus, Canva PowerPoint, Lash Nail Brow Spa, 5 Formats",
    2280,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4623813287",
    "Kit Identité Visuelle Beauté | 160 Modèles Canva Esthéticienne | Branding Kit Institut de Beauté | Templates Instagram Stories & Supports",
    1740,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4649449763",
    "Cartes éducatives et tableaux de routine / Kids Flash Cards & Routine Charts (PDF, FR + EN)",
    719,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4649437358",
    "Bons cadeaux et cartes de fidélité / Beauty Gift Certificates & Loyalty Cards (PPTX, PDF, FR + EN)",
    1199,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4649403230",
    "Six affiches à imprimer, « Un jour de soin » / Six Printable Wall Art Posters (JPG)",
    959,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4623375699",
    "Cartes Après-Soin Institut de Beauté, 10 Modèles PPTX, Cils Sourcils Ongles Visage, Imprimable",
    1440,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4624733718",
    "Formulaires de consultation en beauté | Modèles d'admission de clients | Profil du client de l'esthéticienne et PDF imprimable",
    1440,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4623387359",
    "Beauty Studio Welcome Guide | Paris Beauty Salon PDF | Brow Lash Facial Menu & First Visit Guide | Digital Download",
    1800,
    "eur",
    "txcd_10302000"
  ],
  [
    "etsy-4535762176",
    "The AI Marketing Edge Playbook, SMB Marketing Guide, Digital Business Workbook, AI Prompts for Marketers, 90-Day Action Plan",
    204,
    "eur",
    "txcd_10302000"
  ],
  [
    "etsy-4556199127",
    "Bible Study Card Deck | Old Testament Learning System | Scripture Teaching Tool | Christian Education Resource",
    1199,
    "eur",
    "txcd_10302000"
  ],
  [
    "apple-books-6843050582",
    "De la bibliothèque au catalogue",
    999,
    "eur",
    "txcd_10302000"
  ],
  [
    "apple-books-6843052713",
    "From Library to Catalog",
    999,
    "eur",
    "txcd_10302000"
  ],
  [
    "apple-books-6843301285",
    "Follow Through",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "one-answer-at-a-time",
    "Finding Clients in Online Communities: One Answer at a Time (EPUB ebook, English)",
    699,
    "eur",
    "txcd_10302000"
  ],
  [
    "une-reponse-a-la-fois",
    "Trouver des clients dans les groupes en ligne : Une réponse à la fois (ebook EPUB, français)",
    699,
    "eur",
    "txcd_10302000"
  ],
  [
    "the-shirt-they-wear-again",
    "Selling a Print-on-Demand Shirt: The Shirt They Wear Again (EPUB ebook, English)",
    699,
    "eur",
    "txcd_10302000"
  ],
  [
    "le-t-shirt-quon-remet",
    "Vendre un t-shirt imprimé à la demande : Le t-shirt qu'on remet (ebook EPUB, français)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "here-let-me-show-you",
    "A YouTube Channel for Your Small Business: Here, Let Me Show You (EPUB ebook, English)",
    699,
    "eur",
    "txcd_10302000"
  ],
  [
    "attendez-je-vous-montre",
    "Une chaîne YouTube pour votre petite activité : Attendez, je vous montre (ebook EPUB, français)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "three-customers-first",
    "Testing an Online Business Idea: Three Customers First (EPUB ebook, English)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "trois-clients-dabord",
    "Tester une idée d'activité en ligne : Trois clients d'abord (ebook EPUB, français)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "the-page-missing-from-the-box",
    "Helping Customers Use What They Bought: The Page Missing from the Box (EPUB ebook, English)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "la-page-qui-manquait-dans-la-boite",
    "Aider vos clients à utiliser leur achat : La page qui manquait dans la boîte (ebook EPUB, français)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "one-more-leg-to-stand-on",
    "Adding a Second Source of Income: One More Leg to Stand On (EPUB ebook, English)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "un-pied-de-plus-sous-la-table",
    "Ajouter une deuxième source de revenus : Un pied de plus sous la table (ebook EPUB, français)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "the-first-revenue-stream",
    "Your First Digital Product, Sold by Email: The First Revenue Stream (EPUB ebook, English)",
    449,
    "eur",
    "txcd_10302000"
  ],
  [
    "the-wedding-one-decision-at-a-time",
    "The Wedding, One Decision at a Time (EPUB ebook, English)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "le-mariage-decision-par-decision",
    "Le Mariage, décision par décision (ebook EPUB, français)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "is-that-one-of-yours",
    "Licensing Your Photos: Is That One of Yours? (EPUB ebook, English)",
    699,
    "eur",
    "txcd_10302000"
  ],
  [
    "elle-est-de-vous-cette-photo",
    "Vendre les droits de vos photos : Elle est de vous, cette photo ? (ebook EPUB, français)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "the-valentines-day-blueprint",
    "The Valentine's Day Blueprint (EPUB ebook, English)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "saint-valentin-mode-demploi",
    "Saint-Valentin, mode d'emploi (ebook EPUB, français)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "where-were-we",
    "Teaching a Language One-to-One: Where Were We? (EPUB ebook, English)",
    699,
    "eur",
    "txcd_10302000"
  ],
  [
    "on-en-etait-ou",
    "Donner des cours particuliers de langue : On en était où ? (ebook EPUB, français)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "learning-kituba",
    "Learning Kituba (EPUB ebook, English)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "apprendre-le-kituba",
    "Apprendre le kituba (ebook EPUB, français)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "small-affiliate-program",
    "Starting a Small Affiliate Program: Their Fair Share (EPUB ebook, English)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "petit-programme-affiliation",
    "Créer un petit programme d'affiliation : La part des autres (ebook EPUB, français)",
    699,
    "eur",
    "txcd_10302000"
  ],
  [
    "questions-you-keep-getting",
    "Answering the Questions You Keep Getting: Still True Next Year (EPUB ebook, English)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "repondre-questions-qui-reviennent",
    "Répondre aux questions qui reviennent : Encore vrai l'an prochain (ebook EPUB, français)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "we-met-on-saturday",
    "Staying in Touch After the Market: We Met on Saturday (EPUB ebook, English)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "on-sest-croises-samedi",
    "Garder le contact après le marché : On s'est croisés samedi (ebook EPUB, français)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "theyd-rather-not-say",
    "Serving Embarrassed Customers: They'd Rather Not Say (EPUB ebook, English)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "sans-avoir-a-le-dire",
    "Bien recevoir un client gêné : Sans avoir à le dire (ebook EPUB, français)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "a-friend-sent-me",
    "Getting Referrals from Your Clients: A Friend Sent Me (EPUB ebook, English)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "de-la-part-dune-amie",
    "Se faire recommander par ses clients : De la part d'une amie (ebook EPUB, français)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "who-gets-this-one",
    "Sorting a Small Email List: Who Gets This One? (EPUB ebook, English)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "chacun-son-courrier",
    "Trier sa liste e-mail : Chacun son courrier (ebook EPUB, français)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "anything-else",
    "Offering a Second Purchase Without Pushing: Anything Else? (EPUB ebook, English)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "et-avec-ceci",
    "Proposer un deuxième achat sans insister : Et avec ceci ? (ebook EPUB, français)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "small-useful-finished",
    "Making Your First Digital Product: Small, Useful, Finished (EPUB ebook, English)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "petit-utile-fini",
    "Créer son premier produit numérique : Petit, utile, fini (ebook EPUB, français)",
    699,
    "eur",
    "txcd_10302000"
  ],
  [
    "worth-recommending",
    "Honest Affiliate Marketing: Worth Recommending (EPUB ebook, English)",
    699,
    "eur",
    "txcd_10302000"
  ],
  [
    "ce-qui-merite-detre-recommande",
    "Débuter dans l'affiliation honnêtement : Ce qui mérite d'être recommandé (ebook EPUB, français)",
    599,
    "eur",
    "txcd_10302000"
  ],
  [
    "write-to-the-people-who-said-yes",
    "Starting Your First Newsletter: Write to the People Who Said Yes (EPUB ebook, English)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "ecrire-a-ceux-qui-ont-dit-oui",
    "Créer sa première newsletter : Écrire à ceux qui ont dit oui (ebook EPUB, français)",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "before-you-put-your-name-on-it",
    "Buying and Reworking PLR Content: Before You Put Your Name on It (EPUB ebook, English)",
    699,
    "eur",
    "txcd_10302000"
  ],
  [
    "avant-dy-mettre-votre-nom",
    "Acheter et retravailler un contenu PLR : Avant d'y mettre votre nom (ebook EPUB, français)",
    699,
    "eur",
    "txcd_10302000"
  ],
  [
    "the-shop-in-their-pocket",
    "Building an Online Store for Phones: The Shop in Their Pocket (EPUB ebook, English)",
    899,
    "eur",
    "txcd_10302000"
  ],
  [
    "la-boutique-dans-leur-poche",
    "Créer une boutique en ligne pour téléphone : La boutique dans leur poche (ebook EPUB, français)",
    899,
    "eur",
    "txcd_10302000"
  ]
];

const fingerprint = (values) => createHash('sha256').update(JSON.stringify(values)).digest('hex');

async function stripe(path, fields, idempotencyKey) {
  const headers = {
    authorization: `Bearer ${process.env.STRIPE_CATALOG_KEY}`,
    'stripe-version': '2026-10-28.endive'
  };
  const options = { headers, signal: AbortSignal.timeout(15000) };
  if (fields) {
    headers['content-type'] = 'application/x-www-form-urlencoded';
    headers['idempotency-key'] = idempotencyKey;
    options.method = 'POST';
    options.body = new URLSearchParams(fields);
  }
  const response = await fetch(`https://api.stripe.com/v1/${path}`, options);
  const data = await response.json();
  if (!response.ok) {
    const code = String(data.error?.code || data.error?.type || 'unknown');
    throw Object.assign(new Error(`Stripe HTTP ${response.status} (${code})`), { status: response.status });
  }
  return data;
}

async function listActiveLinks() {
  const links = new Map();
  const query = new URLSearchParams({ active: 'true', limit: '100' });
  while (true) {
    const page = await stripe(`payment_links?${query}`);
    for (const link of page.data) {
      const reference = link.metadata?.cdb_catalog_reference;
      if (reference) links.set(reference, link);
    }
    if (!page.has_more) return links;
    query.set('starting_after', page.data.at(-1).id);
  }
}

async function provision([id, title, amount, currency, taxCode], activeLinks) {
  const reference = fingerprint([id, amount, currency, taxCode, 'managed-v1']);
  const existing = activeLinks.get(reference);
  if (existing) return existing;

  const productId = `prod_cdb_${fingerprint([id, taxCode]).slice(0, 32)}`;
  let product;
  try {
    product = await stripe(`products/${productId}`);
  } catch (error) {
    if (error.status !== 404) throw error;
    product = await stripe('products', {
      id: productId, name: title, tax_code: taxCode, 'metadata[cdb_catalog_id]': id
    }, productId);
  }
  if (!product.livemode || !product.active || product.tax_code !== taxCode || product.metadata?.cdb_catalog_id !== id) {
    throw new Error('Stripe product does not match the catalog.');
  }

  const lookup = `cdb_${reference}`;
  const query = new URLSearchParams({ 'lookup_keys[]': lookup, product: productId, active: 'true' });
  const price = (await stripe(`prices?${query}`)).data[0] || await stripe('prices', {
    product: productId, unit_amount: String(amount), currency, lookup_key: lookup, tax_behavior: 'inclusive'
  }, lookup);
  if (!price.livemode || !price.active || price.type !== 'one_time' || price.unit_amount !== amount ||
      price.currency !== currency || price.tax_behavior !== 'inclusive') {
    throw new Error('Stripe price does not match the catalog.');
  }

  return stripe('payment_links', {
    'managed_payments[enabled]': 'true',
    'line_items[0][price]': price.id,
    'line_items[0][quantity]': '1',
    'metadata[cdb_catalog_id]': id,
    'metadata[cdb_catalog_reference]': reference
  }, `cdb-link-${reference}`);
}

async function main() {
  const ids = new Set();
  for (const [id, title, amount, currency] of catalogue) {
    if (ids.has(id) || !id || !title || !Number.isSafeInteger(amount) || amount < 50 || currency !== 'eur') {
      throw new Error(`Invalid or duplicated catalogue entry: ${id}`);
    }
    ids.add(id);
  }

  if (process.argv.includes('--dry-run')) {
    console.log(`Validated ${ids.size} paid catalogue entries.`);
    return;
  }
  if (process.env.CONTEXT !== 'production') return;
  if (!/^rk_live_/.test(process.env.STRIPE_CATALOG_KEY || '')) {
    throw new Error('Missing live restricted Stripe catalog credential.');
  }

  const activeLinks = await listActiveLinks();
  let succeeded = 0;
  for (const item of catalogue) {
    const [id, title, amount, currency] = item;
    try {
      const link = await provision(item, activeLinks);
      if (!link.active || !link.livemode || !/^https:\/\/buy\.stripe\.com\//.test(link.url)) {
        throw new Error('Stripe did not return an active live payment URL.');
      }
      console.log('CDB_STRIPE_LINK ' + JSON.stringify({ id, title, amount, currency, url: link.url }));
      succeeded += 1;
    } catch (error) {
      console.log('CDB_STRIPE_ERROR ' + JSON.stringify({ id, error: error.message }));
      if (error.status === 401 || error.status === 403 || error.status === 429) break;
    }
  }
  console.log(`CDB_STRIPE_SUMMARY ${succeeded}/${catalogue.length}`);
}

await main().catch((error) => {
  console.error(`CDB_STRIPE_BATCH_ERROR ${error.message}`);
  process.exitCode = 1;
});
