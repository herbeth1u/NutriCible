// scripts/validate/privacy.js : schemaVersion de chaque fichier de données et absence de champ de profil personnel (règle n° 1).
// Entrées : les cinq blocs de données nommés (foods, internal-ingredients, meals, days, config) et le collecteur d'erreurs.
// Sorties : checkPrivacy.

// Aucune donnée personnelle ne doit apparaître dans data/ (dépôt public) : champs de profil interdits.
const PERSONAL_KEYS = [
  'age', 'âge', 'ans', 'taille', 'height', 'heightcm', 'poids', 'weight', 'weightkg', 'weightmin', 'weightmax', 'weightminkg', 'weightmaxkg',
  'sexe', 'sex', 'genre', 'imc', 'bmi', 'bmr', 'metabolisme', 'métabolisme', 'tdee', 'profil', 'profile', 'resting', 'restingkcal', 'longactivekcal',
].map((k) => k.toLowerCase());

function scanKeys(value, path, out) {
  if (Array.isArray(value)) value.forEach((v, i) => scanKeys(v, `${path}[${i}]`, out));
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (PERSONAL_KEYS.includes(k.toLowerCase())) out.push(`${path}.${k} : champ de profil personnel interdit dans le dépôt`);
      scanKeys(v, `${path}.${k}`, out);
    }
  }
}

/** schemaVersion absent ou différent de 1, et champs de profil interdits, dans chaque bloc de données. */
export function checkPrivacy(files, { err, errors }) {
  for (const [name, d] of Object.entries(files)) {
    if (d?.schemaVersion !== 1) err(`${name}.json : schemaVersion absent ou différent de 1`);
    scanKeys(d, name, errors);
  }
}
