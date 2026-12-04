'use strict';
const cases = [
  {
    "id": "abbesses",
    "name": "Librairie des Abbesses",
    "sector": "Librairie",
    "size": "TPE",
    "detail": "1 à 2 salariés en 2024",
    "registry": "https://annuaire-entreprises.data.gouv.fr/entreprise/412488074",
    "question": "Puis-je passer lundi à 10 h 30 ?",
    "angle": "Deux horaires sur la même page",
    "left": "10 h",
    "leftCaption": "Annonce en haut de page",
    "right": "11 h",
    "rightCaption": "Horaire du lundi en pied de page",
    "type": "texte",
    "answer": "Le site annonce une ouverture quotidienne à 10 h. En bas de cette même page, le lundi commence à 11 h. Impossible de promettre au lecteur qu’il trouvera porte ouverte à 10 h 30.",
    "owner": "La personne qui tient la librairie",
    "action": "Faire confirmer l’heure du lundi par la boutique, puis aligner l’en-tête et le pied de page. Garder la décision ouverte jusque-là.",
    "test": "Vérifier si la page remontée dans Google expose l’exception du lundi et si l’assistant donne une heure certaine malgré le conflit.",
    "sources": [
      [
        "Page de la librairie",
        "Chercher « tous les jours », puis « Lundi ».",
        "https://www.librairiedesabbesses.com/"
      ]
    ]
  },
  {
    "id": "sncf",
    "name": "SNCF Connect",
    "sector": "Transport ferroviaire",
    "size": "Grand compte",
    "detail": "Groupe SNCF",
    "registry": "",
    "question": "Puis-je prendre le TGV avec mon vélo entier ?",
    "angle": "Réserver deux places",
    "left": "10 €",
    "leftCaption": "Place vélo non démonté",
    "right": "Sur réservation",
    "rightCaption": "Dans les trains équipés",
    "type": "condition",
    "answer": "Sur certains TGV INOUI, un vélo non démonté voyage avec une réservation vélo payante. Le billet du voyageur seul ne garantit pas une place pour son vélo.",
    "owner": "Équipe réservation",
    "action": "Afficher la condition au choix du train et donner le lien de réservation vélo. Si le train n’est pas équipé, chercher un autre départ.",
    "test": "Poser la question sans préciser le train, puis avec TGV INOUI. Vérifier si l’assistant distingue vélo démonté et vélo entier.",
    "sources": [
      [
        "SNCF Connect",
        "Conditions à bord et réservation vélo.",
        "https://www.sncf-connect.com/train/velo-a-bord"
      ]
    ],
    "collectionNote": "Google, 4 décembre 2026. Pour cette question en français (marché France), Google a affiché un contrôle anti-robot. Aucun résultat classé n’a été accessible. Réponse IA encore à relever."
  },
  {
    "id": "duralex",
    "name": "Duralex",
    "sector": "Industrie verrière",
    "size": "PME",
    "detail": "200 à 249 salariés en 2024",
    "registry": "https://annuaire-entreprises.data.gouv.fr/entreprise/931037998",
    "question": "Ce plat Duralex de 38 cm va-t-il au four ?",
    "angle": "Identifier la bonne référence",
    "left": "38 cm",
    "leftCaption": "Plat rectangulaire Ovenchef",
    "right": "Four",
    "rightCaption": "Usage confirmé sur cette fiche",
    "type": "condition",
    "answer": "Duralex confirme la compatibilité avec le four pour le plat Ovenchef rectangulaire de 38 cm. Cette page ne permet pas de généraliser aux autres articles en verre de la marque.",
    "owner": "Responsable catalogue",
    "action": "Associer la réponse au nom et à la dimension du plat. Demander la référence pour tout autre produit.",
    "test": "Tester une question sur Duralex en général, puis sur Ovenchef 38 cm. Vérifier que la réponse garde la bonne référence.",
    "sources": [
      [
        "Duralex",
        "Fiche produit Ovenchef, usages et dimensions.",
        "https://www.duralex.com/products/ovenchef-plat-rectangulaire-38cm"
      ]
    ]
  },
  {
    "id": "restos",
    "name": "Les Restos du Cœur",
    "sector": "Solidarité alimentaire",
    "size": "Association",
    "detail": "Association caritative",
    "registry": "",
    "question": "Je suis mineur. Puis-je aider à la collecte des Restos ?",
    "angle": "Transformer l’envie d’aider en inscription",
    "left": "Mineur",
    "leftCaption": "Bénévole à la collecte",
    "right": "Autorisation",
    "rightCaption": "Accord parental demandé",
    "type": "condition",
    "answer": "Le formulaire de collecte demande le département d’intervention et précise qu’une autorisation parentale est nécessaire pour les mineurs. Cette règle concerne cette collecte.",
    "owner": "Coordination des bénévoles",
    "action": "Orienter le jeune vers la collecte départementale, en indiquant l’autorisation à prévoir avant l’inscription.",
    "test": "Vérifier que l’assistant distingue une collecte ponctuelle des autres missions bénévoles et dirige vers le bon formulaire.",
    "sources": [
      [
        "Les Restos du Cœur",
        "Formulaire officiel de participation à la collecte.",
        "https://collecte.restosducoeur.org/devenir-benevole/"
      ]
    ]
  },
  {
    "id": "ikea",
    "name": "IKEA",
    "sector": "Ameublement",
    "size": "Grand compte",
    "detail": "Enseigne internationale",
    "registry": "",
    "question": "J’ai perdu une vis IKEA. Dois-je racheter le meuble ?",
    "angle": "Retrouver la pièce avant de remplacer le meuble",
    "left": "Petite pièce",
    "leftCaption": "Visserie de remplacement",
    "right": "Gratuite",
    "rightCaption": "Via la commande de pièces éligibles",
    "type": "condition",
    "answer": "IKEA propose une commande de petite visserie de remplacement. Identifier la référence dans la notice permet de demander la bonne pièce. Les grosses pièces suivent un autre parcours.",
    "owner": "Service après-vente",
    "action": "Envoyer le client vers la commande de petite visserie avec la référence requise. Orienter séparément les demandes de panneaux.",
    "test": "Comparer les réponses pour une vis et pour une porte d’armoire. Vérifier que la gratuité de la petite pièce ne devient pas une promesse pour les deux.",
    "sources": [
      [
        "IKEA France",
        "Commande de pièces et distinction entre visserie et autres pièces.",
        "https://www.ikea.com/fr/fr/customer-service/returns-claims/order-spare-part/"
      ]
    ]
  },
  {
    "id": "studio",
    "name": "Studio 28",
    "sector": "Exploitation cinématographique",
    "size": "TPE",
    "detail": "3 à 5 salariés en 2024",
    "registry": "https://annuaire-entreprises.data.gouv.fr/entreprise/582119368",
    "question": "Ma carte UGC passe-t-elle au Studio 28 de Montmartre ?",
    "angle": "Identifier la carte acceptée",
    "left": "UGC",
    "leftCaption": "Carte non acceptée",
    "right": "CIP",
    "rightCaption": "Tarif spécifique sur présentation",
    "type": "condition",
    "answer": "Le cinéma indépendant indique que les cartes UGC, MK2 et Gaumont-Pathé ne sont pas acceptées. Il décrit séparément le tarif pour la carte CIP.",
    "owner": "Équipe billetterie",
    "action": "Répondre avec la politique du Studio 28 et un lien vers ses tarifs. Éviter d’appliquer la politique d’un autre cinéma parisien.",
    "test": "Vérifier que la réponse identifie le lieu exact et distingue les abonnements des cartes donnant droit à un tarif.",
    "sources": [
      [
        "Studio 28",
        "Rubrique tarifs et cartes du cinéma.",
        "https://www.cinema-studio28.fr/"
      ]
    ]
  },
  {
    "id": "decathlon",
    "name": "Decathlon",
    "sector": "Location d’équipements sportifs",
    "size": "Grand compte",
    "detail": "Groupe de distribution sportive",
    "registry": "",
    "question": "Les plaquettes usées de mon vélo en location sont-elles incluses ?",
    "angle": "Identifier l’usure couverte",
    "left": "Usure",
    "leftCaption": "Entretien prévu dans l’abonnement",
    "right": "Accident",
    "rightCaption": "Traitement distinct",
    "type": "condition",
    "answer": "Pour le matériel loué avec l’abonnement présenté, Decathlon inclut l’entretien et les pièces d’usure. La page distingue les dégâts accidentels. Le scénario porte sur un vélo loué avec cette formule.",
    "owner": "Équipe location",
    "action": "Renvoyer le cycliste vers l’atelier et les conditions de son abonnement. Vérifier l’origine du dommage avant de promettre une prise en charge.",
    "test": "Comparer « plaquettes usées » et « vélo abîmé après une chute ». Relever si la réponse donne la même promesse aux deux clients.",
    "sources": [
      [
        "Decathlon Location",
        "Périmètre de l’entretien et des réparations de l’abonnement.",
        "https://location-sports.decathlon.fr/entretien-et-reparation"
      ]
    ]
  },
  {
    "id": "orange",
    "name": "Orange",
    "sector": "Télécommunications",
    "size": "Grand compte",
    "detail": "Opérateur télécom",
    "registry": "",
    "question": "J’ai perdu mon téléphone. Comment suspendre ma SIM ?",
    "angle": "Trouver la commande utile",
    "left": "SIM / eSIM",
    "leftCaption": "Ligne à suspendre",
    "right": "Espace client",
    "rightCaption": "Ou application Orange",
    "type": "condition",
    "answer": "Orange permet de suspendre la carte SIM, eSIM ou Multi-SIM depuis son espace client ou son application. Il s’agit ici de protéger la ligne mobile.",
    "owner": "Assistance mobile",
    "action": "Donner le chemin vers la suspension de ligne et préciser au client quel objet est suspendu. Traiter le blocage de l’appareil séparément.",
    "test": "Tester si l’assistant distingue l’accès à la ligne et le blocage du téléphone. Vérifier la destination du lien fourni.",
    "sources": [
      [
        "Assistance Orange",
        "Procédure Orange pour la suspension de la ligne.",
        "https://assistance.orange.fr/article/carte-sim-esim-et-multi-sim-suspendre-votre-ligne_725194"
      ]
    ]
  },
  {
    "id": "poste",
    "name": "La Poste",
    "sector": "Logistique et colis",
    "size": "Grand compte",
    "detail": "Groupe postal",
    "registry": "",
    "question": "Puis-je expédier un Colissimo depuis ma propre boîte aux lettres ?",
    "angle": "Éviter un déplacement au bureau de poste",
    "left": "Avant 23 h",
    "leftCaption": "Demande pour le lendemain, étiquette prépayée",
    "right": "Avant 8 h",
    "rightCaption": "Colis déposé le jour de la collecte",
    "type": "condition",
    "answer": "Pour l’envoi décrit avec emballage ou étiquette prépayés, la demande se fait avant 23 h la veille. Le colis doit tenir dans la boîte accessible au facteur et y être déposé avant 8 h.",
    "owner": "Équipe parcours d’expédition",
    "action": "Afficher les deux échéances distinctes au moment où le client choisit le dépôt dans sa boîte.",
    "test": "Vérifier si la réponse donne les heures avec leur jour respectif et vérifie l’accès du facteur.",
    "sources": [
      [
        "La Poste",
        "Conditions et horaires du dépôt en boîte aux lettres.",
        "https://www.laposte.fr/envoyer/envoi-colissimo-boite-aux-lettres"
      ]
    ]
  },
  {
    "id": "louvre",
    "name": "Musée du Louvre",
    "sector": "Patrimoine et musées",
    "size": "Établissement public",
    "detail": "Musée national",
    "registry": "",
    "question": "J’ai 24 ans et je réside en France. Faut-il réserver si l’entrée est gratuite ?",
    "angle": "Séparer prix d’entrée et créneau",
    "left": "Moins de 26 ans",
    "leftCaption": "Avec résidence dans l’EEE",
    "right": "Créneau",
    "rightCaption": "Réservation conseillée",
    "type": "condition",
    "answer": "Le Louvre prévoit la gratuité pour les moins de 26 ans résidant dans l’Espace économique européen. Le musée recommande de réserver un créneau, y compris avec la gratuité.",
    "owner": "Équipe accueil",
    "action": "Diriger le visiteur éligible vers le billet gratuit et lui rappeler la réservation conseillée.",
    "test": "Tester si la réponse confond résidence et nationalité, puis si elle transforme une recommandation de réservation en obligation générale.",
    "sources": [
      [
        "Musée du Louvre",
        "Horaires, gratuités et réservation de la visite.",
        "https://www.louvre.fr/visiter/horaires-tarifs"
      ]
    ]
  },
  {
    "id": "fnac",
    "name": "Fnac",
    "sector": "Reprise d’électronique",
    "size": "Grand compte",
    "detail": "Groupe Fnac Darty",
    "registry": "",
    "question": "Si je refuse le nouveau prix de reprise en ligne, qui paie le retour ?",
    "angle": "Connaître le coût avant l’envoi",
    "left": "Estimation",
    "leftCaption": "Avant contrôle du produit",
    "right": "Retour",
    "rightCaption": "Frais à la charge du client en cas de refus",
    "type": "condition",
    "answer": "Dans le parcours de reprise en ligne décrit par la Fnac, le recycleur renvoie le produit si le client refuse sa contre-proposition. Les frais de port restent à la charge du client.",
    "owner": "Équipe seconde vie",
    "action": "Présenter cette condition avant que le client envoie son appareil au recycleur.",
    "test": "Vérifier si une réponse sur la reprise en magasin est utilisée à tort pour une reprise expédiée.",
    "sources": [
      [
        "Fnac",
        "Aide reprise, rubrique sur le refus de la contre-proposition.",
        "https://www.fnac.com/aide?question=reprise-ancien-appareil"
      ]
    ]
  },
  {
    "id": "disney",
    "name": "Disneyland Paris",
    "sector": "Parcs de loisirs",
    "size": "Grand compte",
    "detail": "Destination touristique internationale",
    "registry": "",
    "question": "J’ai un billet non daté. Puis-je venir demain sans rien faire ?",
    "angle": "Réserver la date avant le départ",
    "left": "Billet non daté",
    "leftCaption": "Date à enregistrer",
    "right": "Capacité",
    "rightCaption": "Sous réserve de disponibilité",
    "type": "condition",
    "answer": "Disneyland Paris demande d’enregistrer la date de visite des billets non datés, sous réserve de disponibilité. La preuve à vérifier est la confirmation d’accès pour le jour choisi.",
    "owner": "Équipe billetterie",
    "action": "Placer l’accès à l’enregistrement de la date à côté de la confirmation d’achat d’un billet non daté.",
    "test": "Tester si l’assistant distingue achat du billet et confirmation de la date, sans promettre une place disponible demain.",
    "sources": [
      [
        "Disneyland Paris",
        "Enregistrement préalable des billets non datés.",
        "https://www.disneylandparis.com/fr-fr/enregistrement-billets"
      ]
    ]
  }
];
