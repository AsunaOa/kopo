# Kopo

[English](README.md)

Kopo est un petit esprit numérique qui vit sur ton bureau. Il a une personnalité, il réagit à ce que tu fais, et tout ce qu'il sait faire d'autre vient de plugins.

> État : développement en cours. Rien n'est encore publié.

## L'idée

- **Un cœur minuscule.** Une fenêtre transparente, un compagnon qui marche, dort et réagit à la souris et au clavier, et une API de plugins.
- **Tout le reste est un plugin.** Notes, historique du presse-papier, minuteur, nouveaux styles pour Kopo. Les fonctions intégrées utilisent la même API que les plugins tiers. Seule exception : l'assistant, qui fait partie de Kopo.
- **Actions rapides.** Survole Kopo et un demi-cercle d'icônes se déploie au-dessus de lui. Kopo regarde l'icône que tu pointes.
- **Discret.** Il ne vole jamais le focus du clavier et ne gêne jamais ton travail.
- **Privé.** Tout reste sur ton ordinateur. Pas de télémétrie, pas de compte. Un plugin doit déclarer ce dont il a besoin, et tu acceptes avant de l'installer.

## Fonctions prévues

- Menu d'actions rapides avec icônes épinglées
- Notes, historique du presse-papier, minuteur
- Parler avec Kopo : tu apportes ta propre clé d'API (Anthropic, OpenAI, Mistral, Gemini, modèles locaux), désactivé tant que tu ne l'as pas configuré. Voir [docs/assistant.md](docs/assistant.md)
- Styles : changer l'apparence de Kopo
- Une fenêtre de gestion (Kopo Hub) pour les réglages et les plugins
- Plus tard : une bibliothèque de plugins

## Plateformes

Windows d'abord. macOS et Linux ensuite.

## Contribuer

Voir [CONTRIBUTING.md](CONTRIBUTING.md) (en anglais).

## Sécurité

Pour signaler une faille, voir [SECURITY.md](SECURITY.md) (en anglais). Merci
de ne pas ouvrir de ticket public pour ça.

## Licence

[MIT](LICENSE)
