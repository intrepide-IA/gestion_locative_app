import versions from '../../landing/nouveautes.json';
import { versionPlusRecente } from './version';

export type VersionNotee = {
  version: string;
  date: string;
  nouveautes: { titre: string; texte: string; ecran?: string }[];
  corrections: string[];
};

/** Même fichier que la page /nouveautes du site : l'application l'embarque pour l'afficher sans connexion. */
export const VERSIONS: VersionNotee[] = versions;

/** Versions sorties après celle que la personne avait. Version inconnue : toute la liste. */
export const versionsDepuis = (depuis: string | null) => VERSIONS.filter((v) => !depuis || versionPlusRecente(v.version, depuis));
