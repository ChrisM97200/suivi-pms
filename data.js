'use strict';
const ALLERGENES=['Gluten','Crustacés','Œufs','Poissons','Arachides','Soja','Lait','Fruits à coque','Céleri','Moutarde','Sésame','Sulfites','Lupin','Mollusques'];
const ZONES=['Frigo','Tente (sol amovible, parois)','Table de la tente','Mandoline','Évier de camping','Tables inox du stand','Plan de travail de la cuisine','Glacières','Vaisselle','Barquettes et bacs (lave-vaisselle ≥ 60 °C)'];
const PRODUITS=['Farine','Levure','Sel','Huile','Eau','Saucisses de Strasbourg précuites','Mozzarella râpée','Cheddar râpé','Poivrons','Choux','Oignons','Sauce tomate','Pickles','Sauces du commerce'];
const REFRIGERES=['Saucisses de Strasbourg précuites','Mozzarella râpée','Cheddar râpé'];
const DEFAUTS={tmax:4,cuisson:63,horsFroid:120,patonMin:120,patonMax:180,trajet:30,poids:83.3,patons:100,contact:5,
  zones:ZONES,produits:PRODUITS,refrigeres:REFRIGERES,fournisseurs:['Métro']};
const FICHES={1:'Température du frigo',2:'Réception et traçabilité',3:'Production',4:'Température des glacières',5:'Cuisson à cœur',6:'Nettoyage et désinfection',7:'Hygiène du personnel',8:'Allergènes',9:'Non-conformités et actions'};
const TABLE_FICHE={releves_frigo:1,receptions:2,production:3,lots_patons:3,releves_glacieres:4,hors_froid:4,cuissons:5,nettoyages:6,personnel:7,controles_personnel:7,allergenes:8,non_conformites:9};
const GESTES=['Retirer déchets et restes','Nettoyer au détergent en frottant','Rincer à l’eau claire','Désinfecter (temps de contact de l’étiquette)','Rincer et sécher au papier jetable'];

/* Plan de marche. jour : décalage en jours ; h : heure fixe ; rel : minutes par rapport à l'ouverture H */
const Z_TENTE=['Tente (sol amovible, parois)','Table de la tente','Mandoline'];
const PLAN=[
 {k:'f3m',jour:-3,h:'08:30',t:'Relevé du frigo (matin)',f:'frigo',m:'matin'},
 {k:'f3s',jour:-3,h:'20:00',t:'Relevé du frigo (soir)',f:'frigo',m:'soir'},
 {k:'f2m',jour:-2,h:'08:30',t:'Relevé du frigo (matin)',f:'frigo',m:'matin'},
 {k:'glace',jour:-2,h:'12:00',t:'Pains de glace au congélateur, glacières propres et fermées'},
 {k:'mat',jour:-2,h:'12:30',t:'Contrôle matériel : sonde, thermomètres, gaz, extincteur, bidons, savon, essuie-mains'},
 {k:'orga',jour:-2,h:'13:00',t:'Confirmer avec l’organisateur : horaires, emplacement, exigences gaz'},
 {k:'f2s',jour:-2,h:'20:00',t:'Relevé du frigo (soir)',f:'frigo',m:'soir'},
 {k:'v0730',jour:-1,h:'07:30',t:'Chien hors du bureau et de la cuisine. Monter la tente ; nettoyer tente, table, mandoline, évier et frigo vidé',f:'net',m:'avant',z:[...Z_TENTE,'Évier de camping','Frigo']},
 {k:'v0830',jour:-1,h:'08:30',t:'Lave-vaisselle (barquettes, bacs). Frigo remis en froid : relevé',f:'frigo',m:'matin'},
 {k:'v0915',jour:-1,h:'09:15',t:'Courses chez Métro : produits froids en dernier, sacs isothermes'},
 {k:'v1030',jour:-1,h:'10:30',t:'Réception : aspect, dates, températures, photo des étiquettes, rangement',f:'recep'},
 {k:'v1115',jour:-1,h:'11:15',t:'Découpe des légumes : bacs fermés et datés, 20 min maximum hors froid',f:'prod'},
 {k:'v1145',jour:-1,h:'11:45',t:'Nettoyer table, mandoline et évier avant la farine',f:'net',m:'entre deux phases',z:['Table de la tente','Mandoline','Évier de camping']},
 {k:'v1200',jour:-1,h:'12:00',t:'Pâte : pesée, pétrissage, repos. Noter les lots de farine et de levure',f:'prod'},
 {k:'v1430',jour:-1,h:'14:30',t:'Pâtons de {poids} g en barquettes fermées, en bas du frigo',f:'prod'},
 {k:'v1530',jour:-1,h:'15:30',t:'Nettoyage final, lave-vaisselle, poubelles, tente démontée et rangée',f:'net',m:'après',z:[...Z_TENTE,'Évier de camping','Barquettes et bacs (lave-vaisselle ≥ 60 °C)']},
 {k:'v1600',jour:-1,h:'16:00',t:'Charger le matériel sec : barnum, tables, four, gaz, évier de camping, bidons, extincteur, sonde'},
 {k:'v2000',jour:-1,h:'20:00',t:'Relevé du frigo, fiches à jour',f:'frigo',m:'soir'},
 {k:'jfrigo',jour:0,rel:-180,t:'Relevé du frigo ; chien hors de la cuisine',f:'frigo',m:'jour J'},
 {k:'jsante',jour:0,rel:-180,t:'Contrôle santé et tenue (exploitant et aide)',f:'perso'},
 {k:'jdep',jour:0,rel:-150,t:'Charger les glacières avec pains de glace ; relevé au départ',f:'glac',m:'départ'},
 {k:'jlot1',jour:0,rel:-120,t:'Sortir le lot 1 de pâtons, charger, partir (trajet {trajet} min maximum)',f:'lot',lot:1},
 {k:'jarr',jour:0,rel:-90,t:'Installation du stand ; relevé des glacières à l’arrivée',f:'glac',m:'arrivée'},
 {k:'jnet',jour:0,rel:-90,t:'Nettoyer les tables inox et l’évier avant le service',f:'net',m:'avant',z:['Tables inox du stand','Évier de camping']},
 {k:'jall',jour:0,rel:-90,t:'Afficher les allergènes sur le stand',f:'allerg'},
 {k:'jlot2',jour:0,rel:-60,t:'Sortir le lot 2 ; four en chauffe',f:'lot',lot:2},
 {k:'jessai',jour:0,rel:-60,t:'Essai de cuisson à la sonde',f:'cuis',m:'essai avant ouverture'},
 {k:'jH',jour:0,rel:0,t:'Ouverture du stand : sortir le lot 3',f:'lot',lot:3},
 {k:'jlot4',jour:0,rel:60,t:'Sortir le lot 4',f:'lot',lot:4},
 {k:'jlot5',jour:0,rel:120,t:'Sortir le lot 5',f:'lot',lot:5},
 {k:'jmic',jour:0,rel:150,t:'Cuisson à cœur à mi-service',f:'cuis',m:'mi-service'},
 {k:'jmig',jour:0,rel:150,t:'Relevé des glacières à mi-service',f:'glac',m:'mi-service'},
 {k:'jfinc',jour:0,rel:285,t:'Cuisson à cœur en fin de service',f:'cuis',m:'fin de service'},
 {k:'jfing',jour:0,rel:300,t:'Fin de service : tri des restes, relevé final des glacières',f:'glac',m:'fin'},
 {k:'jfinn',jour:0,rel:300,t:'Nettoyer le stand avant démontage',f:'net',m:'après',z:['Tables inox du stand','Évier de camping']},
 {k:'jsoir',jour:0,rel:420,t:'Soir : nettoyer cuisine, glacières, vaisselle',f:'net',m:'après',z:['Plan de travail de la cuisine','Glacières','Vaisselle']}
];
/* Les lots sortent à H-2, H-1, H, H+1, H+2 (tableau du PMS) */

const SCHEMAS=[
 ['1. Du fournisseur au client',['Achats la veille (Métro)','*Réception et stockage au frigo (≤ 4 °C)','Pâtons : fermentation de 24 h au frigo','*Chargement en glacières et transport (≤ 30 min)','Installation du stand','Pâtons sortis 2 à 3 h avant enfournement','Assemblage à la commande','*Cuisson (1 min 30 à 430 °C), à cœur ≥ 63 °C','Remise au client, allergènes affichés'],'En rouge : les points critiques (froid et cuisson).'],
 ['2. Préparation à la maison',['Chien hors du bureau et de la cuisine','Monter la tente, nettoyer et désinfecter tente, table, mandoline, frigo','Courses, réception, rangement au frigo','Découpe des légumes, bacs fermés, retour au frigo','Nettoyer le plan de travail','Pâte, façonnage, barquettes (phase farine)','Nettoyage final puis lave-vaisselle'],'Une seule phase à la fois. Le chien ne passe jamais dans la zone.'],
 ['3. Achat et transport',['*Réception : température ≤ 4 °C, emballage, date','Frigo ≤ 4 °C','*Départ : relevé de chaque glacière','Trajet de 30 min maximum, sans le chien','*Arrivée : relevé de chaque glacière'],'Au-dessus de 4 °C : agir tout de suite. Plus de 2 h cumulées hors froid pour un produit sensible : jeter.'],
 ['4. Service sur le stand',['Se laver les mains','Prélever de petites quantités dans la glacière « service », refermer','Assembler à la commande','Cuire 1 min 30 à 430 °C','*Mesurer à cœur (essai, mi-service, fin) : ≥ 63 °C, sinon remettre au four','Remettre au client'],'Produit tombé ou touché par un objet sale : jeter.'],
 ['5. Nettoyage et désinfection',[...GESTES,'Noter sur la fiche 6'],'Frigo : la veille. Tente et mandoline : avant chaque préparation et avant la farine. Tables inox : avant et après chaque service. Cuisine, glacières, vaisselle : le soir.']
];
const PROBLEMES=[['Frigo ou glacière au-dessus de 4 °C','Ajouter de la glace, relever à nouveau ; jeter si plus de 2 h hors froid.'],['Pizzadog sous 63 °C à cœur','Remettre au four, mesurer à nouveau.'],['Produit tombé au sol ou sali','Le jeter.'],['Personne malade (diarrhée, vomissements, plaie infectée)','Elle ne travaille pas.'],['Plus assez d’eau pour les mains','Arrêter le service.'],['Produit rappelé','Le retirer, noter les lots, prévenir l’organisateur et la DDPP si des clients ont pu être exposés.'],['Doute sur un produit','Le jeter et le noter en fiche 9.']];
