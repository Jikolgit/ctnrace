import * as THREE from 'three';

// Atlas bikeTXT.jpg partagé (anciens modèles, voitures, pavés de la route) : chargé une seule fois.
export const atlas = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}bikeTXT.jpg`);
atlas.flipY = false; // convention glTF : l'origine des UV est en haut à gauche
atlas.colorSpace = THREE.SRGBColorSpace;

// Texture du nouveau pilote `new_character` (UV dans [0, 1] sur charactertxt.jpg).
export const characterAtlas = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}charactertxt.jpg`);
characterAtlas.flipY = false; // convention glTF
characterAtlas.colorSpace = THREE.SRGBColorSpace;

// Texture partagée par moto_1 (Rave 110), moto_2, moto_3 et tricycle_1.
// Leurs UV dépassent [0,1] (texture tuilée dans Blender), donc répétition et non bord étiré.
export const motoAtlas = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}all_moto_txt.jpg`);
motoAtlas.flipY = false;
motoAtlas.colorSpace = THREE.SRGBColorSpace;
motoAtlas.wrapS = THREE.RepeatWrapping;
motoAtlas.wrapT = THREE.RepeatWrapping;
motoAtlas.needsUpdate = true;

// Zone des pavés dans bikeTXT (pixels, origine en haut à gauche) : x, y, largeur, hauteur
const SIZE = 1024;
const ROAD = [327, 327, 354, 254]; // tuile raccordable : 2 x 2 périodes du motif
export const ROAD_RECT = new THREE.Vector4(
  ROAD[0] / SIZE,
  ROAD[1] / SIZE,
  ROAD[2] / SIZE,
  ROAD[3] / SIZE
);
export const ROAD_ASPECT = ROAD[3] / ROAD[2]; // hauteur / largeur du motif
