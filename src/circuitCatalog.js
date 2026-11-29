// Circuits du mode Défi. Cette liste est la seule source utilisée par le jeu (écran Défis), l'interface
// admin (liens vers les visualiseurs) et la page /circuits. Pour ajouter un circuit : une entrée ici, son
// aperçu SVG dans public/ et son tracé 3D dans circuits/viewer.js.
export const CIRCUITS = [
  {
    id: 'circuit_1',
    name: 'Circuit 1',
    image: `${import.meta.env.BASE_URL}circuit_1.svg`,
    desc: 'Deux longues lignes droites et deux grands virages.',
  },
];
