import type { Locale } from './locales';
import type { TechPack } from '../data/portfolio';
import catalog from '../data/techpacks.json';

const copy = {
  en: { type: 'Independent development', cover: 'Technical pack cover', language: 'PDF in English' },
  fr: { type: 'Développement indépendant', cover: 'Couverture du dossier technique', language: 'PDF en anglais' },
  es: { type: 'Desarrollo independiente', cover: 'Portada de la ficha técnica', language: 'PDF en inglés' },
};

export function translateTechPack(pack: TechPack, locale: Locale): TechPack {
  const entry = catalog.find(({ id }) => id === pack.id);
  if (!entry) throw new Error('Missing tech pack copy for ' + pack.id);
  const { title, category, description } = entry[locale];
  const labels = copy[locale];
  return {
    ...pack, title, category, description,
    garmentType: labels.type,
    languageLabel: labels.language,
    coverImage: pack.coverImage && {
      ...pack.coverImage,
      alt: `${labels.cover} · ${title} · ${entry.styleCode} / ${entry.revision}`,
    },
  };
}
