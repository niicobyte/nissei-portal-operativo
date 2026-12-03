import { normalizeCategoryText, normalizeComponentName } from "@/data/recepcionCategories";

export const QUICK_ACCESSORIES_BY_TYPE_STORAGE_KEY =
  "nissei_recepcion_accesorios_por_tipo_v2";

export const WEB_ACCESSORIES_CACHE_STORAGE_KEY =
  "nissei_recepcion_accesorios_web_cache_v1";

export const BASE_ACCESSORIES = ["Unidad", "Caja", "Manuales"] as const;

interface ComponentPresetRule {
  match: RegExp;
  extras: string[];
}

const COMPONENT_ACCESSORY_RULES: ComponentPresetRule[] = [
  {
    match: /(AURICULAR|HEADSET|EARBUD|AIRPOD|BUDS)/,
    extras: ["Almohadillas", "Estuche de carga", "Adaptador USB / Dongle"],
  },
  {
    match: /(TV\s*STICK|TV\s*BOX|CONVERSOR|MEDIA\s*PLAYER|CHROMECAST|FIRE\s*TV|APPLE\s*TV)/,
    extras: ["Control Remoto", "Adaptador HDMI", "Fuente de poder"],
  },
  {
    match: /(SMART\s*TV|\bTV\b|TELEVISOR)/,
    extras: ["Control Remoto", "Soporte para pared", "Base / Patas", "Cable de poder"],
  },
  {
    match: /(MONITOR)/,
    extras: ["Base / Soporte", "Fuente / Cargador", "Cable HDMI / DP", "Cable de poder"],
  },
  {
    match: /(PROYECTOR)/,
    extras: ["Control Remoto", "Cable de poder", "Cable HDMI", "Tapa de lente"],
  },
  {
    match: /(CELULAR|SMARTPHONE|IPHONE|TELEFONO)/,
    extras: ["Cargador", "Funda / Carcasa", "Pin extractor SIM"],
  },
  {
    match: /(TABLET|IPAD|TABLETA\s*GRAFICA)/,
    extras: ["Cargador", "Lápiz / Stylus", "Funda / Teclado"],
  },
  {
    match: /(NOTEBOOK|MACBOOK|LAPTOP|ULTRABOOK)/,
    extras: ["Cargador Original", "Cable de poder", "Funda / Mochila"],
  },
  {
    match: /(PC\s*ALL\s*IN\s*ONE|MINI\s*PC|PC\s*MONTADA|\bNUC\b|PC\s*HP)/,
    extras: ["Cable de poder", "Teclado", "Mouse", "Fuente externa"],
  },
  {
    match: /(RELOJ|WATCH|SMARTBAND|PULSERA)/,
    extras: ["Malla / Correa", "Base de carga magnética"],
  },
  {
    match: /(LENTE\s*VR|OCULUS|QUEST|\bVR\b)/,
    extras: ["Controles (Izq/Der)", "Cargador", "Correa / Espuma"],
  },
  {
    match: /(CAMARA\s*IP|CCTV|TIMBRE|CERRADURA)/,
    extras: ["Fuente de alimentación", "Soporte de pared", "Tornillos / Tarugos", "Tarjeta Micro SD"],
  },
  {
    match: /(DRONE)/,
    extras: ["Control Remoto", "Baterías", "Hélices de repuesto", "Cargador / Hub", "Estuche"],
  },
  {
    match: /(ESTABILIZADOR|GIMBAL)/,
    extras: ["Trípode mini", "Pinza / Soporte", "Estuche"],
  },
  {
    match: /(CAMARA|FILMADORA|GOPRO|ACTION\s*CAM)/,
    extras: ["Batería", "Cargador", "Lente", "Tapa de lente", "Correa"],
  },
  {
    match: /(LENTE|OBJETIVO)/,
    extras: ["Tapa delantera", "Tapa trasera", "Parasol", "Estuche"],
  },
  {
    match: /(PARLANTE|SPEAKER|ALTAVOZ|SOUNDBAR|BARRA\s*DE\s*SONIDO|CAJA\s*DE\s*SONIDO|TORRE\s*DE\s*SONIDO|RADIO)/,
    extras: ["Cargador / Fuente", "Control Remoto", "Micrófono", "Cable de poder"],
  },
  {
    match: /(MICROFONO|GRABADORA\s*DE\s*VOZ)/,
    extras: ["Receptor", "Filtro / Espuma", "Estuche", "Clip / Soporte"],
  },
  {
    match: /(IMPRESORA|ETIQUETADORA|ROTULADORA)/,
    extras: ["Fuente / Cable de poder", "Cartuchos / Tintas", "Rollo de papel", "Bandeja"],
  },
  {
    match: /(PS5|PS4|XBOX|NINTENDO|CONSOLA|VIDEO\s*JUEGO|VIDEOJUEGO|VJ\s*CON)/,
    extras: ["Control / Joystick", "Cable HDMI", "Cable de poder", "Base / Soporte"],
  },
  {
    match: /(JOYSTICK|CONTROL|VOLANTE|GAMEPAD)/,
    extras: ["Receptor USB (Dongle)", "Pedales", "Soporte / Abrazadera"],
  },
  {
    match: /(TECLADO|MOUSE|KIT\s*TECLADO)/,
    extras: ["Receptor USB (Dongle)", "Reposamuñecas", "Keycaps / Switches"],
  },
  {
    match: /(ROUTER|SWITCH|EXTENDER|REPETIDOR|MODEM|ACCESS\s*POINT|STARLINK)/,
    extras: ["Fuente de alimentación", "Cable de red (LAN)", "Antenas", "Soporte"],
  },
  {
    match: /(\bUPS\b|NOBREAK|ESTACION\s*DE\s*ENERGIA|ARRANCADOR)/,
    extras: ["Cable de poder", "Cargador", "Pinzas / Adaptadores"],
  },
  {
    match: /(PLANCHA\s*A\s*VAPOR|VAPORIZADOR|PLANCHA)/,
    extras: ["Tanque de agua", "Cepillo", "Dosificador", "Base"],
  },
  {
    match: /(ASPIRAD|LIMPIA\s*VIDRIOS)/,
    extras: ["Base de carga", "Cepillos", "Filtro", "Boquillas / Tubo", "Control Remoto"],
  },
  {
    match: /(HIDROLAV)/,
    extras: ["Pistola / Lanza", "Manguera", "Boquillas", "Recipiente de jabón"],
  },
  {
    match: /(AIRE\s*ACOND|VENTILADOR|CLIMATIZADOR|HUMIDIFIC|PURIFICADOR)/,
    extras: ["Control Remoto", "Base / Pie", "Filtro"],
  },
  {
    match: /(CAFETERA)/,
    extras: ["Portafiltro", "Filtro", "Jarra", "Cuchara dosificadora", "Tanque de agua"],
  },
  {
    match: /(FREIDORA|AIR\s*FRYER|HORNO|MICROONDAS)/,
    extras: ["Canasta / Bandeja", "Rejilla", "Plato giratorio"],
  },
  {
    match: /(LICUADORA|BATIDORA|MIXER|PROCESADORA)/,
    extras: ["Vaso / Jarra", "Tapa", "Cuchillas / Batidores"],
  },
  {
    match: /(SECADOR|PLANCHITA|MODELADOR|RIZADOR)/,
    extras: ["Boquilla / Difusor", "Peines / Cabezales", "Estuche"],
  },
  {
    match: /(AFEITADOR|BARBEADOR|CORTA\s*PELO|TRIMMER|DEPILADOR)/,
    extras: ["Peines guía", "Cargador / Base", "Cepillo limpiador", "Aceite"],
  },
  {
    match: /(TALADRO|ATORNILLADOR|HERRAMIENTA|COMPRESOR|SOLDAR)/,
    extras: ["Batería", "Cargador", "Maletín", "Brocas / Puntas"],
  },
  {
    match: /(PATINET|SCOOTER|BICICLETA)/,
    extras: ["Cargador", "Llave / Herramientas"],
  },
];

interface SmartSubtypeRule {
  match: RegExp;
  exclude?: RegExp;
  subtypeLabel: string;
  extras: string[];
}

const SMART_SUBTYPE_RULES: SmartSubtypeRule[] = [
  // ======================== ASPIRADORAS (ORDENADAS DE MAYOR A MENOR ESPECIFICIDAD) ========================
  {
    match:
      /(?=.*(?:ASPIRAD|VACUUM|ROBOROCK|DREAME|ROOMBA|TINECO))(?=.*(?:VEHICUL|PARA\s*AUTO|\bAUTO\b|CAR\s*VACUUM|12V|ENCENDEDOR|DE\s*MANO|HANDHELD|A-?CV|NLAH|DAVC))/,
    exclude: /(ROBOT|VERTICAL|STICK|\bF25\b|\bX20\b|\bX10\b)/,
    subtypeLabel: "Aspiradora de Mano / Vehículo",
    extras: [
      "Boquilla rinconera",
      "Cepillo para tapicería",
      "Manguera flexible",
      "Filtro HEPA",
      "Cable 12V / Carga",
      "Bolso / Estuche",
    ],
  },
  {
    match:
      /(?=.*(?:ASPIRAD|VACUUM|ROBOROCK|DREAME|TINECO))(?=.*(?:WET\s*(?:&|AND)?\s*DRY|SECO\s*Y\s*HUMEDO|LAVA\s*PISO|FREGADORA|\bF25\b|WD5|DYAD|\bH12\b|\bH14\b|FLOOR\s*WASHER))/,
    exclude: /(ROBOT|VCROBOT|ROOMBA)/,
    subtypeLabel: "Aspiradora Vertical Seco / Húmedo",
    extras: [
      "Base de carga / Autolimpieza",
      "Contenedor de agua limpia",
      "Contenedor de agua sucia",
      "Rodillo / Cepillo",
      "Filtro HEPA",
      "Cepillo de limpieza",
      "Cable de poder",
      "Solución limpiadora",
    ],
  },
  {
    match:
      /(?=.*(?:ROBOT|ROOMBA|ROBOROCK|DREAME|VCROBOT))(?=.*(?:OMNI|ESTACION\s*OMNI|AGUA\s*LIMPIA.*AGUA\s*SUCIA|TANQUE.*AGUA\s*SUCIA|\bX20\b|\bX40\b|L10S\s*ULTRA|L20\s*ULTRA|Q\s*REVO|S7\s*MAXV\s*ULTRA|S8\s*PRO\s*ULTRA))/,
    subtypeLabel: "Robot con Estación Omni (Agua Limpia/Sucia)",
    extras: [
      "Estación Omni / Base",
      "Contenedor de agua limpia",
      "Contenedor de agua sucia",
      "Bolsa de polvo de la base",
      "Mopas giratorias (x2)",
      "Rampa de la base",
      "Cepillo central",
      "Cepillo lateral",
      "Filtro de la aspiradora",
      "Cable de poder",
    ],
  },
  {
    match:
      /(?=.*(?:ROBOT|ROOMBA|ROBOROCK|DREAME|VCROBOT))(?=.*(?:AUTOVACIADO|VACIADO\s*AUTOMATICO|AUTO[- ]?EMPTY|BOLSA\s*DE\s*POLVO|2\.5\s*L|VCROBOT360|\bX10\b|S10\+|S20\+|Q7\s*MAX\+|Q8\s*MAX\+))/,
    subtypeLabel: "Robot con Base de Autovaciado",
    extras: [
      "Base de carga y autovaciado",
      "Bolsa de polvo de la base",
      "Contenedor de polvo / agua",
      "Mopas",
      "Cepillo central",
      "Cepillo lateral",
      "Filtro de la aspiradora",
      "Cable de poder",
    ],
  },
  {
    match: /(ROBOT\s*VACUUM|ASPIRADORA?\s*ROBOT|VCROBOT|ROOMBA|\bQ7\b|\bQ5\b|\bE10\b|\bE12\b|\bS10\b|\bS20\b)/,
    subtypeLabel: "Aspiradora Robot",
    extras: [
      "Base de carga",
      "Fuente / Cargador",
      "Depósito de polvo",
      "Tanque de agua / Mopa",
      "Cepillo central",
      "Cepillo lateral",
      "Filtro HEPA",
    ],
  },
  {
    match:
      /(?=.*(?:ASPIRAD|VACUUM))(?=.*(?:STANLEY|KARCHER|\b15\s*L\b|\b20\s*L\b|\b30\s*L\b|TACHO|TRINEO|INDUSTRIAL))/,
    subtypeLabel: "Aspiradora de Tacho / Polvo y Agua",
    extras: [
      "Manguera flexible",
      "Tubos de extensión",
      "Cepillo de piso",
      "Boquilla rinconera",
      "Bolsa recolectora",
      "Filtro espuma / tela",
      "Ruedas",
    ],
  },
  {
    match:
      /(?=.*(?:ASPIRAD|VACUUM|DYSON))(?=.*(?:VERTICAL|STICK|2\s*IN\s*1|2\s*EN\s*1|\bG20\b|\bG10\b|\bG9\b|SV47|\bV8\b|\bV10\b|\bV11\b|\bV12\b|\bV15\b|CICLONIC|ESCOBA))/,
    exclude: /(ROBOT|VCROBOT)/,
    subtypeLabel: "Aspiradora Vertical Inalámbrica",
    extras: [
      "Tubo extensor",
      "Cepillo motorizado de piso",
      "Boquilla 2 en 1 / Rinconera",
      "Soporte de pared / Base",
      "Cargador / Fuente",
      "Batería",
      "Filtro HEPA",
    ],
  },

  // ======================== AURICULARES ========================
  {
    match: /(BUDS|AIRPODS|TWS|EARBUDS|FREEBUDS|\bWF-)/,
    subtypeLabel: "Auricular Inalámbrico TWS",
    extras: ["Estuche de carga", "Almohadillas (Pares)"],
  },
  {
    match:
      /(?=.*(?:AURICULAR|HEADSET|HEADPHONE|REDRAGON|HYPERX|RAZER|LOGITECH|STEELSERIES))(?=.*(?:GAMER|ZEUS|H510|CLOUD|KRAKEN|BLACKSHARK|G435|G733|ARCTIS|7\.1))/,
    subtypeLabel: "Headset Gamer",
    extras: [
      "Micrófono desmontable",
      "Receptor USB (Dongle)",
      "Cable Audio / Splitter",
      "Almohadillas",
    ],
  },
  {
    match:
      /(?=.*(?:AURICULAR|HEADPHONE))(?=.*(?:\bWH-|ULT\s*WEAR|TUNE|LIVE|SPACE|AU200|MAJOR|VINCHA|OVER[- ]?EAR))/,
    subtypeLabel: "Auricular Vincha Bluetooth",
    extras: ["Estuche / Funda", "Cable auxiliar 3.5mm"],
  },

  // ======================== IMPRESORAS ========================
  {
    match: /(?=.*(?:IMPRESORA\s*3D|BAMBU|ELEGOO|CREALITY|NEPTUNE|ENDER|ANYCUBIC))(?=.*(?:COMBO|\bAMS\b))/,
    subtypeLabel: "Impresora 3D Combo AMS",
    extras: [
      "Unidad AMS / AMS Lite",
      "Tubos PTFE",
      "Porta carrete",
      "Placa PEI",
      "Cable de poder",
      "Kit de herramientas",
    ],
  },
  {
    match: /(IMPRESORA\s*3D|BAMBU\s*LAB|ELEGOO|CREALITY|NEPTUNE|ENDER|ANYCUBIC)/,
    subtypeLabel: "Impresora 3D",
    extras: [
      "Porta carrete",
      "Placa PEI",
      "Cable de poder",
      "Memoria SD / USB",
      "Kit de herramientas",
    ],
  },
  {
    match: /(TERMICA|ETIQUETADORA|ROTULADORA|3NSTAR|\bRPI\b|\bTDR\b|80\s*MM|58\s*MM|NIIMBOT)/,
    subtypeLabel: "Impresora Térmica / Etiquetadora",
    extras: ["Fuente / Adaptador", "Cable de poder", "Cable USB", "Rollo térmico"],
  },
  {
    match: /(ECOTANK|L3250|L3210|L4260|L1250|L5590|PIXMA|SMART\s*TANK)/,
    subtypeLabel: "Impresora Multifunción / Tanque",
    extras: ["Cable de poder", "Cable USB", "Botellas de tinta"],
  },

  // ======================== ROUTERS / REDES ========================
  {
    match: /(STARLINK)/,
    subtypeLabel: "Kit Starlink",
    extras: [
      "Antena Starlink",
      "Base / Pie (Kickstand)",
      "Fuente de alimentación",
      "Cable Starlink",
      "Router WiFi Starlink",
    ],
  },
  {
    match: /(DECO|\bMESH\b|EERO|ORBI|\bHALO\b)/,
    subtypeLabel: "Sistema WiFi Mesh",
    extras: ["Unidades Mesh (Nodos)", "Fuentes de alimentación", "Cable de red (LAN)"],
  },

  // ======================== PARLANTES ========================
  {
    match: /(SOUNDBAR|BARRA\s*DE\s*SONIDO)/,
    subtypeLabel: "Barra de Sonido (Soundbar)",
    extras: ["Subwoofer", "Control Remoto", "Cable HDMI / Óptico", "Fuente / Cable de poder"],
  },
  {
    match: /(PARTYBOX|TORRE\s*DE\s*SONIDO|CAJA\s*DE\s*SONIDO|KARAOKE|ENCORE)/,
    subtypeLabel: "Parlante Torre / PartyBox",
    extras: ["Cable de poder", "Micrófono inalámbrico", "Control Remoto"],
  },
  {
    match:
      /(?=.*(?:PARLANTE|SPEAKER|JBL|SONY|ULT\s*FIELD))(?=.*(?:FLIP|CHARGE|GRIP|\bGO\b|CLIP|XTREME|ULT\s*FIELD|BOOM|PORTATIL))/,
    subtypeLabel: "Parlante Portátil Bluetooth",
    extras: ["Correa / Tira", "Mosquetón"],
  },

  // ======================== MICRÓFONOS ========================
  {
    match:
      /(?=.*(?:MICROFONO|MIC\b|LARK|BOYA|HOLLYLAND|RODE|SARAMONIC))(?=.*(?:LARK|WIRELESS\s*GO|DJI\s*MIC|BY-V|BY-WM|BLINK|MICWDUO|INALAMBRIC|SOLAPA|LAVALIER))/,
    subtypeLabel: "Micrófono Inalámbrico Lavalier",
    extras: [
      "Estuche de carga",
      "Transmisores (TX)",
      "Receptor (RX)",
      "Paravientos (Peludo / Espuma)",
      "Imanes / Clips",
      "Funda",
    ],
  },
  {
    match: /(?=.*(?:MICROFONO|HYPERX|QUADCAST|BLUE\s*YETI|FIFINE|SHURE))(?=.*(?:USB|ESTUDIO|CONDENSADOR|QUADCAST|PODCAST))/,
    subtypeLabel: "Micrófono de Estudio / USB",
    extras: ["Base / Trípode", "Filtro antipop / Espuma", "Adaptador de rosca"],
  },

  // ======================== CAFETERAS ========================
  {
    match: /(?=.*CAFETERA)(?=.*(?:NESPRESSO|DOLCE\s*GUSTO|CAPSULA))/,
    subtypeLabel: "Cafetera de Cápsulas",
    extras: ["Tanque de agua", "Bandeja de goteo", "Porta cápsulas"],
  },
  {
    match: /(?=.*CAFETERA)(?=.*(?:ESPRESSO|PORTAFILTRO|DEDICA|\bCM1\b|\bCM24\b))/,
    subtypeLabel: "Cafetera Espresso",
    extras: ["Portafiltro", "Cuchara dosificadora / Tamper", "Tanque de agua", "Bandeja de goteo"],
  },
  {
    match: /(?=.*CAFETERA)(?=.*(?:GOTEO|DOLCE\s*AROMA|JARRA))/,
    subtypeLabel: "Cafetera de Goteo",
    extras: ["Jarra de vidrio", "Portafiltro", "Filtro permanente", "Cuchara dosificadora"],
  },

  // ======================== CÁMARAS / FLASH ========================
  {
    match: /(GOPRO|INSTA360|OSMO\s*ACTION|ACTION\s*CAM)/,
    subtypeLabel: "Cámara de Acción / 360",
    extras: ["Batería", "Carcasa / Frame", "Soporte adhesivo / Montura", "Tapa protectora", "Estuche"],
  },
  {
    match: /(GODOX|\bFLASH\b|SPEEDLITE|AD300|AD600|V100|V350)/,
    subtypeLabel: "Flash / Iluminación",
    extras: ["Batería", "Cargador", "Zapata / Base", "Difusor", "Estuche"],
  },

  // ======================== CONSOLAS ========================
  {
    match: /(NINTENDO\s*SWITCH|\bSWITCH\b)/,
    subtypeLabel: "Nintendo Switch",
    extras: ["Joy-Con (Izq/Der)", "Dock / Base TV", "Correas / Grip", "Cargador Original", "Cable HDMI"],
  },
  {
    match: /(CONSOLA\s*PORTATIL|R36|SUP\s*GAME|STEAM\s*DECK|ROG\s*ALLY|GAME350)/,
    subtypeLabel: "Consola Portátil",
    extras: ["Tarjeta Micro SD", "Cable AV / HDMI", "Estuche"],
  },
  {
    match: /(\bPS5\b|\bPS4\b|CFI-\d|XBOX)/,
    subtypeLabel: "Consola de Sobremesa",
    extras: ["Control / Joystick", "Cable HDMI", "Cable de poder", "Base / Soporte"],
  },
];

interface WebAccessoryKeywordRule {
  match: RegExp;
  label: string;
}

const WEB_ACCESSORY_KEYWORD_RULES: WebAccessoryKeywordRule[] = [
  { match: /\b(estacion\s*omni|estacion\s*base|base\s*de\s*autolimpieza|base\s*de\s*vaciado|autovaciado|auto-empty)\b/i, label: "Base de carga y autovaciado" },
  { match: /\b(base\s*de\s*carga|dock\s*de\s*carga|charging\s*dock|charging\s*base)\b/i, label: "Base de carga" },
  { match: /\b(agua\s*limpia|tanque\s*(?:de\s*)?agua\s*limpia|clean\s*water\s*tank)\b/i, label: "Contenedor de agua limpia" },
  { match: /\b(agua\s*sucia|tanque\s*(?:de\s*)?agua\s*sucia|dirty\s*water\s*tank)\b/i, label: "Contenedor de agua sucia" },
  { match: /\b(compartimiento\s*del\s*agua|tanque\s*de\s*agua|deposito\s*de\s*agua|water\s*tank)\b/i, label: "Contenedor de agua" },
  { match: /\b(compartimiento\s*del\s*polvo|deposito\s*de\s*polvo|dust\s*bin|dustbox)\b/i, label: "Depósito de polvo" },
  { match: /\b(bolsa(?:s)?\s*(?:de|para)\s*(?:el\s*)?polvo|dust\s*bag)\b/i, label: "Bolsa de polvo de la base" },
  { match: /\b(mopas?\s*giratorias?|almohadillas?\s*fregona|paño\s*mopa|mopa)\b/i, label: "Mopas" },
  { match: /\b(rampa)\b/i, label: "Rampa de la base" },
  { match: /\b(cepillo\s*principal|cepillo\s*central|cepillo\s*de\s*rodillo|main\s*brush|roller\s*brush)\b/i, label: "Cepillo principal / Rodillo" },
  { match: /\b(cepillo\s*lateral|cepillos?\s*laterales|side\s*brush)\b/i, label: "Cepillo lateral" },
  { match: /\b(cepillo\s*de\s*limpieza|cleaning\s*brush)\b/i, label: "Cepillo de limpieza" },
  { match: /\b(filtro(?:s)?\s*hepa|sistema\s*de\s*filtracion|filtro\s*de\s*aire)\b/i, label: "Filtro HEPA" },
  { match: /\b(boquilla\s*(?:para\s*)?(?:rincones|hendiduras|estrecha)|crevice\s*tool)\b/i, label: "Boquilla rinconera" },
  { match: /\b(manguera\s*flexible|manguera)\b/i, label: "Manguera flexible" },
  { match: /\b(tubo\s*(?:de\s*)?extension|tubo\s*extensor|extension\s*wand)\b/i, label: "Tubo extensor" },
  { match: /\b(solucion\s*limpiadora|liquido\s*limpiador|cleaning\s*solution)\b/i, label: "Solución limpiadora" },
  { match: /\b(control\s*remoto|mando\s*a\s*distancia|remote\s*control)\b/i, label: "Control Remoto" },
  { match: /\b(estuche\s*de\s*carga|caja\s*de\s*carga|charging\s*case)\b/i, label: "Estuche de carga" },
  { match: /\b(almohadillas|gomas\s*auditivas|ear\s*tips|eartips)\b/i, label: "Almohadillas" },
  { match: /\b(receptor\s*usb|dongle|receptor\s*inalambrico)\b/i, label: "Receptor USB (Dongle)" },
  { match: /\b(fuente\s*de\s*alimentacion|fuente\s*de\s*poder|adaptador\s*de\s*corriente|power\s*adapter)\b/i, label: "Fuente de alimentación" },
  { match: /\b(cable\s*de\s*alimentacion|cable\s*de\s*poder|power\s*cord)\b/i, label: "Cable de poder" },
  { match: /\b(cable\s*(?:de\s*red|lan|ethernet|rj45))\b/i, label: "Cable de red (LAN)" },
  { match: /\b(cable\s*hdmi|cable\s*displayport)\b/i, label: "Cable HDMI / DP" },
  { match: /\b(soporte\s*(?:de|para)\s*pared|wall\s*mount)\b/i, label: "Soporte de pared" },
  { match: /\b(lapiz\s*(?:optico|tactil)|stylus|s\s*pen)\b/i, label: "Lápiz / Stylus" },
  { match: /\b(funda|estuche\s*protector|carrying\s*case)\b/i, label: "Estuche / Funda" },
  { match: /\b(tripode|trípode|tripod)\b/i, label: "Trípode" },
  { match: /\b(paravientos|antiviento|deadcat|windscreen)\b/i, label: "Paravientos" },
  { match: /\b(helices?\s*de\s*repuesto|propellers)\b/i, label: "Hélices de repuesto" },
  { match: /\b(unidad\s*ams|ams\s*lite)\b/i, label: "Unidad AMS / AMS Lite" },
];

export interface ProductAccessoryKeyMeta {
  primaryKey: string;
  skuKey: string | null;
  modelKey: string | null;
  componentKey: string;
  isProductScoped: boolean;
  cleanSku: string | null;
  cleanModelLabel: string | null;
  displayLabel: string;
}

export interface SmartAccessoryInferenceResult {
  accessories: string[];
  subtypeLabel: string | null;
}

function normalizeMatchText(text?: string | null): string {
  return (text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z0-9.+&/\-\s]/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

/**
 * Fusiona varias listas de accesorios eliminando duplicados sin distinguir mayúsculas/tildes.
 */
export function mergeAccessoryLists(
  ...lists: Array<ReadonlyArray<string> | undefined | null>
): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      const clean = String(raw || "").trim();
      if (!clean) continue;
      const norm = clean
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();
      if (seen.has(norm)) continue;
      seen.add(norm);
      result.push(clean);
    }
  }

  return result;
}

/**
 * Convierte un código de producto SATI (ej. 6154585, 8134922, 870754) en candidatos
 * de SKU para consultar en el catálogo de Nissei (original, sin prefijo 6/7/8/9 y prefijos de rubro).
 */
export function normalizeSatiSkuCandidates(codigoProducto?: string | null): string[] {
  const raw = String(codigoProducto || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
  if (!raw || raw === "N/A" || raw === "NA" || raw === "0" || raw === "S/N") {
    return [];
  }

  const candidates: string[] = [raw];
  const baseNumeric = /^[6789](\d{5,6})$/.exec(raw)?.[1] || (/^\d{4,6}$/.test(raw) ? raw : "");
  if (baseNumeric && !candidates.includes(baseNumeric)) {
    candidates.push(baseNumeric);
  }

  if (baseNumeric) {
    for (const prefix of ["ELE-", "FX-", "PC-", "CEL-", "AUD-", "GAM-", "FOT-", "HOG-"]) {
      const prefixed = `${prefix}${baseNumeric}`;
      if (!candidates.includes(prefixed)) {
        candidates.push(prefixed);
      }
    }
  }

  return candidates;
}

/**
 * Devuelve una clave canónica por tipo de componente para almacenar accesos directos
 * de respaldo cuando la orden no tiene SKU ni modelo identificable.
 */
export function getComponentAccessoryKey(tipoComponente?: string | null): string {
  const raw = (tipoComponente || "").trim();
  if (!raw) return "GENERAL";
  const norm = normalizeComponentName(raw);
  if (!norm || norm === "GENERAL" || norm === "SIN ESPECIFICAR") {
    return "GENERAL";
  }
  return norm;
}

/**
 * Construye claves canónicas específicas por SKU y por Modelo para aislar accesos directos
 * por producto sin globalizar toda una categoría.
 */
export function getProductAccessoryKeys(params: {
  codigoProducto?: string | null;
  marca?: string | null;
  modelo?: string | null;
  tipoComponente?: string | null;
}): ProductAccessoryKeyMeta {
  const componentKey = getComponentAccessoryKey(params.tipoComponente);
  const rawSku = String(params.codigoProducto || "").trim().toUpperCase();
  const cleanSku =
    rawSku &&
    rawSku !== "N/A" &&
    rawSku !== "NA" &&
    rawSku !== "0" &&
    rawSku !== "S/N" &&
    /[A-Z0-9]{3,}/.test(rawSku)
      ? rawSku.replace(/[^A-Z0-9_-]/g, "")
      : null;

  const rawMarca = String(params.marca || "").trim();
  const rawModelo = String(params.modelo || "").trim();
  const invalidTokens = new Set([
    "EQUIPO",
    "GENERICO",
    "GENERAL",
    "SIN MODELO",
    "SIN MARCA",
    "S/N",
    "N/A",
    "NA",
    "VARIOS",
    "OTRO",
  ]);

  const normMarca = normalizeMatchText(rawMarca);
  const normModelo = normalizeMatchText(rawModelo);
  const hasValidMarca = Boolean(normMarca && !invalidTokens.has(normMarca));
  const hasValidModelo = Boolean(normModelo && !invalidTokens.has(normModelo));

  let modelKey: string | null = null;
  let cleanModelLabel: string | null = null;

  if (hasValidModelo) {
    if (hasValidMarca && !normModelo.startsWith(normMarca)) {
      modelKey = `MODEL::${normMarca}::${normModelo}`;
      cleanModelLabel = `${rawMarca} ${rawModelo}`.trim();
    } else {
      modelKey = `MODEL::${normModelo}`;
      cleanModelLabel = rawModelo;
    }
  } else if (hasValidMarca) {
    cleanModelLabel = rawMarca;
  }

  const skuKey = cleanSku ? `SKU::${cleanSku}` : null;
  const primaryKey = skuKey || modelKey || componentKey;
  const isProductScoped = Boolean(skuKey || modelKey);

  const componentLabel = (params.tipoComponente || "").trim() || "General";
  const displayLabel = cleanModelLabel
    ? cleanSku
      ? `${cleanModelLabel} · SKU ${cleanSku}`
      : cleanModelLabel
    : cleanSku
      ? `SKU ${cleanSku}`
      : componentLabel;

  return {
    primaryKey,
    skuKey,
    modelKey,
    componentKey,
    isProductScoped,
    cleanSku,
    cleanModelLabel,
    displayLabel,
  };
}

/**
 * Retorna la lista predeterminada de accesos directos para el tipo de componente dado,
 * combinando la base común (Unidad, Caja, Manuales) con sugerencias específicas.
 */
export function getDefaultAccessoriesForComponent(
  tipoComponente?: string | null
): string[] {
  const norm = normalizeCategoryText(tipoComponente) || normalizeComponentName(tipoComponente);
  const combined: string[] = [...BASE_ACCESSORIES];

  if (norm && norm !== "OTRO" && norm !== "GENERAL") {
    const matched = COMPONENT_ACCESSORY_RULES.find((rule) => rule.match.test(norm));
    if (matched) {
      return mergeAccessoryLists(combined, matched.extras);
    }
  }

  return combined;
}

/**
 * Infiere accesorios específicos por modelo, marca, subtipo o texto técnico recuperado de web.
 */
export function inferSmartProductAccessories(params: {
  codigoProducto?: string | null;
  tipoComponente?: string | null;
  marca?: string | null;
  modelo?: string | null;
  extraContextText?: string | null;
}): SmartAccessoryInferenceResult {
  const combinedNorm = normalizeMatchText(
    [
      params.tipoComponente || "",
      params.marca || "",
      params.modelo || "",
      params.extraContextText || "",
    ].join(" ")
  );

  for (const rule of SMART_SUBTYPE_RULES) {
    if (rule.match.test(combinedNorm) && (!rule.exclude || !rule.exclude.test(combinedNorm))) {
      return {
        accessories: mergeAccessoryLists(BASE_ACCESSORIES, rule.extras),
        subtypeLabel: rule.subtypeLabel,
      };
    }
  }

  const webExtras = params.extraContextText
    ? extractExtraAccessoriesFromWebText(params.extraContextText)
    : [];

  return {
    accessories: mergeAccessoryLists(
      getDefaultAccessoriesForComponent(params.tipoComponente),
      webExtras
    ),
    subtypeLabel: null,
  };
}

/**
 * Extrae accesorios mencionados explícitamente en descripciones técnicas o fragmentos web.
 */
export function extractExtraAccessoriesFromWebText(webText: string): string[] {
  if (!webText || !webText.trim()) return [];
  const norm = webText
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");

  const found: string[] = [];
  for (const rule of WEB_ACCESSORY_KEYWORD_RULES) {
    if (rule.match.test(norm)) {
      found.push(rule.label);
    }
  }
  return mergeAccessoryLists(found);
}
