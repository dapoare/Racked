export type HairStyle = 'short' | 'mohawk' | 'long' | 'afro' | 'bun' | 'curly' | 'bald' | 'cap' | 'beanie' | 'side' | 'spiky';
export type Accessory = 'none' | 'shades' | 'glasses' | 'headband' | 'beard' | 'visor';

export interface AvatarSpec {
  name: string;
  bg: string;
  skin: string;
  hair: HairStyle;
  hairColor: string;
  shirt: string;
  acc: Accessory;
  accColor?: string;
}

export const AVATARS: AvatarSpec[] = [
  { name: 'Ace', bg: '#ffcc33', skin: '#f1c7a1', hair: 'cap', hairColor: '#e63946', shirt: '#1d3557', acc: 'none' },
  { name: 'Blaze', bg: '#ff6b4a', skin: '#8d5a3b', hair: 'mohawk', hairColor: '#1b1b1b', shirt: '#212121', acc: 'shades' },
  { name: 'Luna', bg: '#9b7bff', skin: '#f6d2b8', hair: 'long', hairColor: '#2b1a10', shirt: '#ffcc33', acc: 'none' },
  { name: 'Duke', bg: '#3ec98a', skin: '#5b3a26', hair: 'bald', hairColor: '#000', shirt: '#f2efe6', acc: 'beard', accColor: '#1f140d' },
  { name: 'Iris', bg: '#4ea3e6', skin: '#e9b48f', hair: 'bun', hairColor: '#c2413a', shirt: '#0b1210', acc: 'glasses', accColor: '#111' },
  { name: 'Kai', bg: '#ff8cbe', skin: '#c68e63', hair: 'spiky', hairColor: '#f4d03f', shirt: '#2e2a5a', acc: 'none' },
  { name: 'Nova', bg: '#00c2c7', skin: '#7a4b2f', hair: 'afro', hairColor: '#1a110b', shirt: '#ff6b4a', acc: 'headband', accColor: '#ffcc33' },
  { name: 'Jet', bg: '#1d2433', skin: '#f0c9a5', hair: 'side', hairColor: '#111', shirt: '#00e5ff', acc: 'visor', accColor: '#00e5ff' },
  { name: 'Gem', bg: '#e8c05c', skin: '#a8714c', hair: 'curly', hairColor: '#3b2416', shirt: '#7b2cbf', acc: 'none' },
  { name: 'Rook', bg: '#a3b1ba', skin: '#f3d1b5', hair: 'beanie', hairColor: '#2b8db4', shirt: '#3a4046', acc: 'beard', accColor: '#8a5a32' },
  { name: 'Vex', bg: '#7c1322', skin: '#d9a07a', hair: 'short', hairColor: '#e8e8e8', shirt: '#111', acc: 'shades' },
  { name: 'Pip', bg: '#8fd36b', skin: '#f6d9c2', hair: 'short', hairColor: '#d1782c', shirt: '#4ea3e6', acc: 'glasses', accColor: '#7c1322' },
];
