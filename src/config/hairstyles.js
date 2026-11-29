
/**
 * Hairstyle catalog configuration.
 * Each GLB contains its own Head Reference, Scalp, and hair mesh.
 */

function createHairstyle(entry) {
  const id = entry.id.toLowerCase();
  return {
    id,
    catalogId: entry.id,
    name: entry.name,
    gender: entry.gender,
    faceShapes: entry.faceShapes,
    length: entry.length,
    texture: entry.texture,
    category: 'New Collection',
    description: entry.name,
    modelPath: `/models/${entry.id}.glb`,
    referenceImagePath: `/hairstyle-references/${entry.id}.png`,
    hairWidthFactor: 1.8,
    forceDefaultMaterial: true,
    doubleSidedMaterial: true,
    defaultMaterial: {
      color: 0x171411,
      roughness: 0.65,
      metalness: 0.02
    },
    scalpMaterial: {
      color: 0x171411,
      roughness: 0.65,
      metalness: 0.02
    }
  };
}

export const HAIR_COLORS = [
  { id: 'natural-black', name: 'Natural Black', hex: '#171411' },
  { id: 'soft-black', name: 'Soft Black', hex: '#29231F' },
  { id: 'dark-brown', name: 'Dark Brown', hex: '#38251B' },
  { id: 'chocolate-brown', name: 'Chocolate Brown', hex: '#4A3024' },
  { id: 'medium-brown', name: 'Medium Brown', hex: '#65432F' },
  { id: 'light-brown', name: 'Light Brown', hex: '#805A3B' },
  { id: 'ash-brown', name: 'Ash Brown', hex: '#6B6258' },
  { id: 'chestnut-brown', name: 'Chestnut Brown', hex: '#75452F' },
  { id: 'auburn', name: 'Auburn', hex: '#8A422B' },
  { id: 'dark-blonde', name: 'Dark Blonde', hex: '#A17B45' },
  { id: 'golden-blonde', name: 'Golden Blonde', hex: '#C49A55' },
  { id: 'honey-blonde', name: 'Honey Blonde', hex: '#D5AC68' },
  { id: 'platinum-blonde', name: 'Platinum Blonde', hex: '#D8CDB8' },
  { id: 'silver-gray', name: 'Silver Gray', hex: '#99958D' }
];

export const DEFAULT_HAIR_COLOR_ID = 'natural-black';

export const HAIRSTYLE_CATALOG = [
  { id: 'HS001', name: 'Short wavy side-part', gender: 'Male', faceShapes: ['Oval', 'Square'], length: 'Short', texture: 'Wavy' },
  { id: 'HS002', name: 'Short layered curtain hair', gender: 'Male', faceShapes: ['Oval', 'Diamond'], length: 'Short', texture: 'Straight' },
  { id: 'HS003', name: 'Braided updo with loose strands', gender: 'Female', faceShapes: ['Oval', 'Round'], length: 'Long', texture: 'Straight' },
  { id: 'HS004', name: 'Low double buns', gender: 'Female', faceShapes: ['Oblong', 'Diamond'], length: 'Long', texture: 'Straight' },
  { id: 'HS005', name: 'Layered hair with bangs', gender: 'Female', faceShapes: ['Oblong', 'Oval'], length: 'Short', texture: 'Straight' },
  { id: 'HS006', name: 'Side-swept bob', gender: 'Female', faceShapes: ['Round', 'Square'], length: 'Short', texture: 'Straight' },
  { id: 'HS007', name: 'Sleek side-part bob', gender: 'Male', faceShapes: ['Oval', 'Round'], length: 'Short', texture: 'Straight' },
  { id: 'HS008', name: 'Short rounded curtain bob', gender: 'Female', faceShapes: ['Heart', 'Oblong'], length: 'Short', texture: 'Straight' },
  { id: 'HS009', name: 'Wavy bob', gender: 'Female', faceShapes: ['Oblong', 'Heart'], length: 'Short', texture: 'Wavy' },
  { id: 'HS010', name: 'Layered side-swept bob', gender: 'Female', faceShapes: ['Round', 'Square'], length: 'Short', texture: 'Straight' },
  { id: 'HS011', name: 'Straight side-part lob', gender: 'Female', faceShapes: ['Round', 'Oval'], length: 'Short', texture: 'Straight' },
  { id: 'HS012', name: 'Long curly hair with bangs', gender: 'Female', faceShapes: ['Oblong', 'Heart'], length: 'Long', texture: 'Curly' },
  { id: 'HS013', name: 'Long straight side-part hair', gender: 'Female', faceShapes: ['Round', 'Oval'], length: 'Long', texture: 'Straight' },
  { id: 'HS014', name: 'Long wavy hair with top bun', gender: 'Female', faceShapes: ['Round', 'Oval'], length: 'Long', texture: 'Wavy' },
  { id: 'HS015', name: 'Long side-swept wavy hair', gender: 'Female', faceShapes: ['Square', 'Heart'], length: 'Long', texture: 'Wavy' },
  { id: 'HS016', name: 'Short textured curtain hair', gender: 'Male', faceShapes: ['Oval', 'Diamond'], length: 'Short', texture: 'Wavy' },
  { id: 'HS017', name: 'Side-swept double braids', gender: 'Female', faceShapes: ['Heart', 'Diamond'], length: 'Long', texture: 'Straight' },
  { id: 'HS018', name: 'Short wavy bob with bangs', gender: 'Female', faceShapes: ['Oblong', 'Heart'], length: 'Short', texture: 'Wavy' }
];

const catalogIds = HAIRSTYLE_CATALOG.map((entry) => entry.id);
if (new Set(catalogIds).size !== catalogIds.length) {
  throw new Error('Hairstyle catalog contains duplicate IDs.');
}

export const HAIRSTYLES = Object.fromEntries(
  HAIRSTYLE_CATALOG.map((entry) => [entry.id.toLowerCase(), createHairstyle(entry)])
);

export const DEFAULT_HAIRSTYLE_ID = 'hs001';
