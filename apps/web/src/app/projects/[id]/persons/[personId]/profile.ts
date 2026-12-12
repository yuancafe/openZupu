export type Identity = {
  id: string;
  projectId: string;
  surname?: string;
  givenName?: string;
  birthDate?: string;
  generationNumber?: number;
};

export type Person = Identity & {
  isLiving: boolean;
  avatarUrl?: string;
  sex?: string;
  deathDate?: string;
  biography?: string;
  notes?: string;
  originalSurname?: string;
  adoptedSurname?: string;
  genealogicalName?: string;
  courtesyName?: string;
  artName?: string;
  tabooName?: string;
  posthumousName?: string;
  childhoodName?: string;
  generationCharacter?: string;
  rankInSiblings?: string;
  nativePlaceId?: string;
  ancestralPlaceId?: string;
  residencePlaceId?: string;
  nativePlace?: Place;
  ancestralPlace?: Place;
  residencePlace?: Place;
  patrilinealDna?: string;
  matrilinealDna?: string;
  dnaSampleId?: string;
  dnaMarkers?: string;
  occupations?: {id: string; title: string; type: string; startDate?: string; endDate?: string}[];
  statusRecords?: {id: string; statusValue: string; statusType: string; date?: string}[];
  socialAssociations?: {id: string; fromId: string; toId: string; relationType: string; notes?: string}[];
  customFields?: {id: string; fieldName: string; fieldValue: string}[];
};

export type Match = {person: Identity & {patrilinealDna?: string; matrilinealDna?: string}; score: number; reasons: string[]};
export type Place = {id: string; name: string; historicalName?: string};
export type Relation = {
  id: string;
  projectId: string;
  fromPersonId: string;
  toPersonId: string;
  fromPerson?: Identity;
  toPerson?: Identity;
  relationType: string;
  status: string;
};
export type Source = {id: string; title: string; author?: string; volume?: string; dynasty?: string; page?: string};
export type Citation = {id: string; predicate: string; quote?: string; interpretation?: string; sourceId?: string; confidence: number};

export function fullName(person: Identity) {
  const name = [person.surname, person.givenName].filter(Boolean);
  return name.join(/[\u3400-\u9fff]/.test(name.join("")) ? "" : " ");
}

export function numericForm(data: FormData, ...numbers: string[]) {
  return Object.fromEntries(Array.from(data, ([key, raw]) => {
    const value = String(raw).trim();
    return [key, !value ? null : numbers.includes(key) ? Number(value) : value];
  }));
}

// Produce a small square portrait and strip the original file's metadata.
export async function portrait(file: File) {
  if (!["image/png","image/jpeg","image/webp"].includes(file.type) || file.size > 10 * 1024 * 1024) throw new Error();
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const size = Math.min(image.width, image.height);
    canvas.width = canvas.height = Math.min(size,512);
    const context = canvas.getContext("2d");
    if (!context || !size) throw new Error();
    context.fillStyle = "white";
    context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(image,(image.width-size)/2,(image.height-size)/2,size,size,0,0,canvas.width,canvas.height);
    const url = canvas.toDataURL("image/jpeg",.86);
    return url.length <= 200000 ? url : canvas.toDataURL("image/jpeg",.6);
  } finally {
    image.close();
  }
}
