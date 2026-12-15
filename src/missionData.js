// Données des missions du mode Livraison (sans navigateur ni stockage : lues aussi par l'interface admin et le
// serveur, via gameSettings.js). La progression et les réglages appliqués sont dans missions.js.

// Les six missions narratives se déroulent à Cotonou, sur la carte 1.
export const CITY_COUNT = 1;
export const MISSIONS_PER_CITY = 6;
export const MISSION_COUNT = CITY_COUNT * MISSIONS_PER_CITY;
export const cityName = (city) => `Ville ${city}`;
// Carte (deliveryMap.js) sur laquelle se joue chaque ville
const MAP_OF_CITY = { 1: 1 };
export const cityMapNumber = (city) => MAP_OF_CITY[city] ?? 1;
// Ville d'une mission (numéro global) et son numéro dans la ville
export const missionCity = (n) => Math.ceil(n / MISSIONS_PER_CITY);
export const missionInCity = (n) => ((n - 1) % MISSIONS_PER_CITY) + 1;

// Capacité de la moto : nombre maximal de produits transportés à la fois. Une mission qui en compte plus
// demande plusieurs allers-retours au point de chargement. (Plus tard : motos à débloquer, plus grandes.)
export const BIKE_CAPACITY = 3;

// Contenu des missions. title (facultatif) : titre affiché en gras en tête du panneau de description ; description
// (facultatif) : texte affiché sous ce titre dans le menu Missions.
// pickup (facultatif) : point de chargement où l'on prend les produits avant de pouvoir livrer
// (sans pickup, les produits sont déjà chargés au départ).
// timeLimit (facultatif) : délai en secondes pour tout livrer, sinon Game Over.
// Chaque point (chargement ou livraison) est au bord d'une rue de deliveryMap.js :
//  - road : nom de la rue ; at : position le long de la rue (y pour une rue verticale, x pour une horizontale) ;
//  - side : côté du trottoir où l'on livre (rue verticale : -1 ouest, +1 est ; horizontale : -1 nord, +1 sud).
// Garder les points à une vingtaine de mètres au moins des carrefours (place pour freiner).
const CITY_1_MISSIONS = [
  {
    // Mission 1 (tutoriel) : un seul colis déjà chargé, à livrer d'un point A à un point B.
    title: 'Un nouveau Job',
    description:
      "Dossou cherche du travail pour subvenir à ses besoins et régler ses dettes. Grâce à Tonton Koffi, son mécanicien, il rencontre Mr ADJOVI, un commerçant qui lui confie sa première mission : livrer un colis à un client dans Cotonou. C'est le début de sa nouvelle activité de livreur.",
    deliveries: [
      { name: 'Ferrari Lounge', road: 'Rue 1520', at: 392, side: -1 }, // point de livraison du tutoriel
    ],
  },
  {
    // Mission 2 : charger deux produits au Marché Dantokpa, puis les livrer dans le quartier
    title: 'Prendre ses marques',
    description:
      "Après sa première expérience, Dossou poursuit son travail de livreur. Il commence à prendre ses marques et reçoit deux nouvelles courses de livraison dans Cotonou.",
    pickup: { name: 'Marché Dantokpa', road: 'Rue Bel Air', at: 470, side: -1 },
    deliveries: [
      { name: 'Nora Hôtel', road: 'Rue 1650', at: 200, side: 1 },
      { name: 'Boutique Kpondehou', road: 'Rue 1460', at: 300, side: 1 },
    ],
  },
  {
    // Mission 3 : la tournée qui permet à Dossou de retrouver Junior.
    title: "Ami d'enfance",
    description:
      "Alors qu'il poursuit son activité, Dossou fait une rencontre inattendue avec une vieille connaissance.",
    pickup: { name: 'Entrepôt Ségbeya', road: 'Rue 1310', at: 300, side: 1 },
    deliveries: [
      { name: 'Pharmacie Senade', road: 'Rue 1614', at: 360, side: -1 },
      { name: 'École Kpondehou', road: 'Rue 1460', at: 190, side: -1 },
    ],
  },
  {
    // Mission 4 : Dossou continue ses livraisons sans participer aux courses.
    title: 'Optimiste',
    description:
      "Malgré la proposition de Junior, Dossou décide de rester concentré sur son travail de livreur, convaincu qu'il arrivera à s'en sortir avec son petit boulot.",
    pickup: { name: 'Marché Dantokpa', road: 'Rue Bel Air', at: 470, side: -1 },
    deliveries: [
      { name: 'Akpakpa', road: 'Rue 1180', at: 440, side: -1 },
      { name: 'Ferrari Lounge', road: 'Rue 1520', at: 392, side: -1 },
      { name: 'Boulangerie Ayelawadje', road: 'Rue 1180', at: 320, side: 1 },
    ],
  },
  {
    // Mission 5 : la rencontre avec Baba intervient après la dernière livraison.
    title: 'La dette',
    description:
      "Pendant ses livraisons, Dossou tombe sur une personne qu'il aurait préféré éviter. Cette rencontre va lui rappeler l'urgence de sa situation financière.",
    pickup: { name: 'Marché Dantokpa', road: 'Rue Bel Air', at: 470, side: -1 },
    deliveries: [
      { name: 'Nora Hôtel', road: 'Rue 1650', at: 200, side: 1 },
      { name: 'Boutique Kpondehou', road: 'Rue 1460', at: 300, side: 1 },
    ],
  },
  {
    // Mission 6 : après Baba, Dossou accepte finalement la proposition de Junior.
    title: 'Contraintes',
    description:
      "Après sa rencontre avec Baba et face à la pression liée à sa dette, Dossou finit par reconsidérer la proposition de Junior. Pour gagner rapidement de l'argent et faire face à ses obligations, il décide de reprendre contact avec lui afin de discuter des opportunités qu'il lui avait proposées.",
    objective: { name: 'Junior', road: 'Rue 1660', at: 450, side: 1 },
    deliveries: [],
  },
];

// Les coordonnées de la ville 1 ont été agrandies de 50 % dans deliveryMap.js.
// Les positions le long des rues doivent suivre la même échelle.
const CITY_1_SCALE = 1.5;
const scaleMissionPoint = (point) => ({ ...point, at: point.at * CITY_1_SCALE });
const scaleMission = (mission) => ({
  ...mission,
  pickup: mission.pickup ? scaleMissionPoint(mission.pickup) : mission.pickup,
  deliveries: mission.deliveries.map(scaleMissionPoint),
  objective: mission.objective ? scaleMissionPoint(mission.objective) : mission.objective,
});

export const MISSIONS = CITY_1_MISSIONS.map(scaleMission);

export const baseMission = (n) => MISSIONS[n - 1] ?? MISSIONS[0];

// Réglages modifiables dans l'interface admin (gameSettings.js, réglage « missions ») : gain par produit livré,
// point de chargement et réserve de points de livraison de la ville.
export const DEFAULT_REWARD = 50; // Fric par produit livré
export const DEFAULT_FUEL_PRICE = 20; // Fric le plein à la station essence
const DEFAULT_PICKUPS = {
  1: { name: 'Marché Dantokpa', road: 'Rue Bel Air', at: 470, side: -1 },
};
export const defaultPickup = (city) => {
  const pickup = DEFAULT_PICKUPS[city] ?? DEFAULT_PICKUPS[1];
  return scaleMissionPoint(pickup);
};
const poolOf = (city) => [
  ...new Map(
    MISSIONS.slice((city - 1) * MISSIONS_PER_CITY, city * MISSIONS_PER_CITY)
      .filter(Boolean)
      .flatMap((m) => m.deliveries)
      .map((d) => [d.name, d])
  ).values(),
];
// Réserve de points de livraison de Cotonou, sans doublon.
export const deliveryPool = (city) => {
  const pool = poolOf(city);
  return pool.length ? pool : poolOf(1);
};
// Plus grand nombre de livraisons possible dans une mission (réglage admin) : la plus grande réserve
export const MAX_DELIVERIES = Math.max(...Array.from({ length: CITY_COUNT }, (_, i) => deliveryPool(i + 1).length));

// Réglages par défaut de la mission n : active, nombre de livraisons et départ (produits déjà chargés ou à aller
// chercher) tels qu'écrits ci-dessus, gain par livraison et prix du plein
export const missionDefaults = (n) => {
  const mission = baseMission(n);
  return {
    enabled: true,
    deliveries: mission.deliveries.length,
    reward: DEFAULT_REWARD,
    fuelPrice: DEFAULT_FUEL_PRICE,
    loaded: !mission.pickup,
  };
};
