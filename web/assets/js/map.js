/* Delta Force Tracker — Zero Dam interactive map.
   Ported from the single-file Zero Dam viewer (Leaflet 1.9.4, vendored
   locally in assets/leaflet/). Map tiles, floor-plan overlays and the
   icon sprite are still loaded from cdn.th.gl — see the docs note in
   the integration report; downloading the whole tile set is infeasible.
   Marker data (581 markers) is embedded here, copied verbatim from
   the viewer. Tile/sprite/overlay URLs live in data/map-tiles.json
   (fetched in init) — see BUG 30. All user-facing strings come
   from i18n map.* keys via
   DFT.t() — there is no second i18n table in this file.
   No cheats, no game-file access, no backend. */

"use strict";

(function () {
  var DFT = window.DFT;

  /* ---------- embedded data (verbatim from the viewer) ---------- */

  var ICONS = {"player_spawn": [2, 68, 64, 64], "extract": [68, 68, 64, 64], "extract_random": [134, 68, 64, 64], "extract_conditional": [200, 68, 64, 64], "extract_paid": [266, 68, 64, 64], "recon": [2, 2, 64, 64], "wire_fence": [68, 2, 64, 64], "zipline": [134, 2, 64, 64], "boss": [200, 2, 64, 64], "shop_station": [266, 2, 64, 64], "decon_room": [332, 2, 64, 64], "keycard_room": [329, 398, 58, 58], "code_room": [332, 68, 64, 64], "mandel_brick": [68, 398, 64, 64], "decoding_station": [134, 398, 64, 64], "high_value": [266, 332, 64, 64], "fishing_zone": [200, 398, 64, 64], "c_premium_suitcase": [68, 200, 64, 64], "c_safe": [134, 266, 64, 64], "c_hidden_stash": [134, 332, 64, 64], "c_small_safe": [266, 332, 64, 64], "c_computer_case": [2, 200, 64, 64], "c_computer": [2, 464, 54, 54], "c_server": [2, 200, 64, 64], "c_computer_bag": [2, 398, 64, 64], "c_ammo_crate": [134, 134, 64, 64], "c_field_supply_box": [200, 134, 64, 64], "c_large_weapon_crate": [68, 266, 64, 64], "c_weapon_crates": [2, 332, 64, 64], "c_flight_case": [68, 332, 64, 64], "c_premium_storage_box": [332, 332, 64, 64], "c_military_med_kit": [332, 200, 64, 64], "c_pile_of_medical_supplies": [266, 266, 64, 64], "c_cargo_truck": [2, 134, 64, 64], "c_storage_box": [68, 134, 64, 64], "c_locker": [266, 200, 64, 64], "c_tool_cabinet": [266, 398, 61, 61], "c_drawer": [200, 266, 64, 64], "c_cement_truck": [332, 266, 64, 64], "c_bird_nest": [266, 134, 64, 64], "c_piece_of_clothing": [332, 134, 64, 64], "c_travel_bag": [134, 200, 64, 64], "c_courier_carton": [200, 200, 64, 64], "c_briefcase": [2, 266, 64, 64], "c_climbing_bag": [134, 200, 64, 64], "c_garbage_bin": [200, 332, 64, 64]};

  var OVERLAYS = null; // set from data/map-tiles.json in init()

  var VALUABLE = new Set(["boss", "code_room", "decoding_station",
    "high_value", "keycard_room", "mandel_brick"]);

  var FLOOR_COUNT = {"ground": 457, "f1": 23, "f2": 49, "f3": 52, "f4": 0};

  /* Tile config lives in data/map-tiles.json (fetched in init) so no
     third-party URL appears in this file. The tiles/sprite/overlays
     themselves still load from cdn.th.gl at runtime — a deliberate,
     documented hotlink: the tile set is far too large to vendor. */
  var SPRITE = null, TILE = null; // set from data/map-tiles.json in init()

  var BOUNDS = L.latLngBounds([[-831180.25,277069.395],[-669203.25,439242.005]]);
  var TRANS = [0.0031571299247141675, -874.7440781769501, 0.003160942602962149, 2627.31306296573];

  var MARKERS = [
["c_ammo_crate",-797078,343411,"loot_military","ground"],
["c_ammo_crate",-792700,359936,"loot_military","ground"],
["c_ammo_crate",-791350,357498,"loot_military","ground"],
["c_ammo_crate",-791331,340894,"loot_military","ground"],
["c_ammo_crate",-791061,336518,"loot_military","ground"],
["c_ammo_crate",-790655,371657,"loot_military","ground"],
["c_ammo_crate",-788032,358997,"loot_military","ground"],
["c_ammo_crate",-781523,378382,"loot_military","ground"],
["c_ammo_crate",-769266,322842,"loot_military","ground"],
["c_ammo_crate",-764569,369579,"loot_military","ground"],
["c_ammo_crate",-763628,384099,"loot_military","ground"],
["c_ammo_crate",-757035,390022,"loot_military","ground"],
["c_ammo_crate",-750520,373519,"loot_military","ground"],
["c_bird_nest",-795083,365620,"loot_bags","ground"],
["c_bird_nest",-793780,358347,"loot_bags","ground"],
["c_bird_nest",-792068,372583,"loot_bags","ground"],
["c_bird_nest",-791883,353584,"loot_bags","ground"],
["c_bird_nest",-790671,385717,"loot_bags","ground"],
["c_bird_nest",-788399,371365,"loot_bags","ground"],
["c_bird_nest",-787760,387661,"loot_bags","ground"],
["c_bird_nest",-785309,382360,"loot_bags","ground"],
["c_bird_nest",-783521,357980,"loot_bags","ground"],
["c_bird_nest",-776827,321753,"loot_bags","ground"],
["c_bird_nest",-771828,335315,"loot_bags","ground"],
["c_bird_nest",-771165,323838,"loot_bags","ground"],
["c_bird_nest",-769839,390095,"loot_bags","ground"],
["c_bird_nest",-767534,329369,"loot_bags","ground"],
["c_bird_nest",-766574,361542,"loot_bags","ground"],
["c_bird_nest",-765839,328083,"loot_bags","ground"],
["c_bird_nest",-764832,326868,"loot_bags","ground"],
["c_bird_nest",-764725,351449,"loot_bags","ground"],
["c_bird_nest",-762937,384463,"loot_bags","ground"],
["c_bird_nest",-762412,338750,"loot_bags","ground"],
["c_bird_nest",-760448,357648,"loot_bags","ground"],
["c_bird_nest",-759328,355469,"loot_bags","ground"],
["c_bird_nest",-755672,391034,"loot_bags","ground"],
["c_bird_nest",-754913,351521,"loot_bags","ground"],
["c_bird_nest",-753839,345280,"loot_bags","ground"],
["c_briefcase",-791564,364014,"loot_bags","ground"],
["c_briefcase",-790430,361175,"loot_bags","ground"],
["c_briefcase",-788499,369739,"loot_bags","ground"],
["c_briefcase",-786583,368204,"loot_bags","ground"],
["c_briefcase",-785835,368374,"loot_bags","ground"],
["c_briefcase",-785566,367623,"loot_bags","ground"],
["c_briefcase",-785085,368268,"loot_bags","ground"],
["c_briefcase",-769330,353240,"loot_bags","ground"],
["c_briefcase",-751539,394726,"loot_bags","ground"],
["c_briefcase",-749129,394665,"loot_bags","ground"],
["c_briefcase",-745864,393563,"loot_bags","ground"],
["c_cargo_truck",-791705,349548,"loot_tools","ground"],
["c_cargo_truck",-789849,371368,"loot_tools","ground"],
["c_cargo_truck",-782862,374460,"loot_tools","ground"],
["c_cargo_truck",-772952,325785,"loot_tools","ground"],
["c_cargo_truck",-766095,368462,"loot_tools","ground"],
["c_cement_truck",-786117,338720,"loot_tools","ground"],
["c_cement_truck",-779320,382639,"loot_tools","ground"],
["c_cement_truck",-779118,331661,"loot_tools","ground"],
["c_cement_truck",-777997,338759,"loot_tools","ground"],
["c_cement_truck",-775455,335884,"loot_tools","ground"],
["c_cement_truck",-767228,365831,"loot_tools","ground"],
["c_climbing_bag",-791564,363872,"loot_bags","ground"],
["c_climbing_bag",-789135,370217,"loot_bags","ground"],
["c_climbing_bag",-788121,367186,"loot_bags","ground"],
["c_climbing_bag",-786600,364520,"loot_bags","ground"],
["c_climbing_bag",-785768,369501,"loot_bags","ground"],
["c_climbing_bag",-780512,341631,"loot_bags","ground"],
["c_climbing_bag",-772720,359892,"loot_bags","ground"],
["c_climbing_bag",-771610,358320,"loot_bags","ground"],
["c_climbing_bag",-768510,355080,"loot_bags","ground"],
["c_computer",-795616,336326,"loot_tech","ground"],
["c_computer",-791533,364151,"loot_tech","ground"],
["c_computer",-790567,362052,"loot_tech","ground"],
["c_computer",-787329,363221,"loot_tech","ground"],
["c_computer",-785338,368240,"loot_tech","ground"],
["c_computer_case",-801000,373953,"loot_tech","ground"],
["c_computer_case",-795272,337418,"loot_tech","ground"],
["c_computer_case",-790770,363922,"loot_tech","ground"],
["c_computer_case",-790645,364192,"loot_tech","ground"],
["c_computer_case",-790605,364312,"loot_tech","ground"],
["c_computer_case",-790313,363157,"loot_tech","ground"],
["c_computer_case",-789527,365149,"loot_tech","ground"],
["c_computer_case",-789173,368178,"loot_tech","ground"],
["c_computer_case",-788774,371099,"loot_tech","ground"],
["c_computer_case",-788449,363326,"loot_tech","ground"],
["c_computer_case",-788202,362999,"loot_tech","ground"],
["c_computer_case",-788145,362193,"loot_tech","ground"],
["c_computer_case",-787953,368058,"loot_tech","ground"],
["c_computer_case",-787936,363364,"loot_tech","ground"],
["c_computer_case",-786860,370311,"loot_tech","ground"],
["c_computer_case",-773061,330628,"loot_tech","ground"],
["c_computer_case",-769526,337686,"loot_tech","ground"],
["c_computer_case",-768938,337969,"loot_tech","ground"],
["c_computer_case",-756705,363822,"loot_tech","ground"],
["c_computer_case",-747475,389998,"loot_tech","ground"],
["c_computer_case",-747443,390067,"loot_tech","ground"],
["c_computer_case",-745229,391899,"loot_tech","ground"],
["c_courier_carton",-794938,336909,"loot_bags","ground"],
["c_courier_carton",-793781,369110,"loot_bags","ground"],
["c_courier_carton",-785690,364570,"loot_bags","ground"],
["c_courier_carton",-784415,367914,"loot_bags","ground"],
["c_courier_carton",-781040,360990,"loot_bags","ground"],
["c_courier_carton",-768366,379919,"loot_bags","ground"],
["c_courier_carton",-756556,363872,"loot_bags","ground"],
["c_field_supply_box",-792891,353752,"loot_military","ground"],
["c_field_supply_box",-792252,373260,"loot_military","ground"],
["c_field_supply_box",-792105,377614,"loot_military","ground"],
["c_field_supply_box",-784958,375356,"loot_military","ground"],
["c_field_supply_box",-778698,362478,"loot_military","ground"],
["c_field_supply_box",-776440,360410,"loot_military","ground"],
["c_field_supply_box",-773876,325843,"loot_military","ground"],
["c_field_supply_box",-767836,357718,"loot_military","ground"],
["c_field_supply_box",-767363,378482,"loot_military","ground"],
["c_field_supply_box",-767042,344820,"loot_military","ground"],
["c_field_supply_box",-765608,348236,"loot_military","ground"],
["c_field_supply_box",-761081,350606,"loot_military","ground"],
["c_field_supply_box",-756162,382716,"loot_military","ground"],
["c_field_supply_box",-756101,347665,"loot_military","ground"],
["c_flight_case",-795408,364975,"loot_military","ground"],
["c_flight_case",-794315,369059,"loot_military","ground"],
["c_flight_case",-785068,377345,"loot_military","ground"],
["c_flight_case",-774769,335677,"loot_military","ground"],
["c_flight_case",-773886,359140,"loot_military","ground"],
["c_flight_case",-772830,334651,"loot_military","ground"],
["c_flight_case",-758966,362010,"loot_military","ground"],
["c_garbage_bin",-799638,359893,"loot_bags","ground"],
["c_garbage_bin",-791160,347395,"loot_bags","ground"],
["c_garbage_bin",-790407,380917,"loot_bags","ground"],
["c_garbage_bin",-774708,357630,"loot_bags","ground"],
["c_garbage_bin",-764982,387259,"loot_bags","ground"],
["c_garbage_bin",-759083,359662,"loot_bags","ground"],
["c_hidden_stash",-797055,357514,"loot_secure","ground"],
["c_hidden_stash",-796285,354269,"loot_secure","ground"],
["c_hidden_stash",-792144,368003,"loot_secure","ground"],
["c_hidden_stash",-787712,355400,"loot_secure","ground"],
["c_hidden_stash",-784420,372062,"loot_secure","ground"],
["c_hidden_stash",-782211,380322,"loot_secure","ground"],
["c_hidden_stash",-781759,337433,"loot_secure","ground"],
["c_hidden_stash",-757601,394757,"loot_secure","ground"],
["c_hidden_stash",-749907,387532,"loot_secure","ground"],
["c_hidden_stash",-743307,388411,"loot_secure","ground"],
["c_large_weapon_crate",-803014,363722,"loot_military","ground"],
["c_large_weapon_crate",-796396,362302,"loot_military","ground"],
["c_large_weapon_crate",-793547,371852,"loot_military","ground"],
["c_large_weapon_crate",-791924,362957,"loot_military","ground"],
["c_large_weapon_crate",-790789,364102,"loot_military","ground"],
["c_large_weapon_crate",-788386,363238,"loot_military","ground"],
["c_large_weapon_crate",-786178,376046,"loot_military","ground"],
["c_large_weapon_crate",-785253,367224,"loot_military","ground"],
["c_large_weapon_crate",-784900,365779,"loot_military","ground"],
["c_large_weapon_crate",-776684,336141,"loot_military","ground"],
["c_large_weapon_crate",-775334,359530,"loot_military","ground"],
["c_large_weapon_crate",-771770,335066,"loot_military","ground"],
["c_large_weapon_crate",-747334,389764,"loot_military","ground"],
["c_military_med_kit",-792947,339673,"loot_medical","ground"],
["c_military_med_kit",-788764,368741,"loot_medical","ground"],
["c_military_med_kit",-787831,363567,"loot_medical","ground"],
["c_military_med_kit",-787242,363708,"loot_medical","ground"],
["c_military_med_kit",-771110,390717,"loot_medical","ground"],
["c_military_med_kit",-768420,323452,"loot_medical","ground"],
["c_military_med_kit",-758118,396682,"loot_medical","ground"],
["c_military_med_kit",-754043,376086,"loot_medical","ground"],
["c_military_med_kit",-749833,395356,"loot_medical","ground"],
["c_piece_of_clothing",-805574,374089,"loot_bags","ground"],
["c_piece_of_clothing",-805240,374111,"loot_bags","ground"],
["c_piece_of_clothing",-795800,364585,"loot_bags","ground"],
["c_piece_of_clothing",-794597,367653,"loot_bags","ground"],
["c_piece_of_clothing",-792368,372149,"loot_bags","ground"],
["c_piece_of_clothing",-791131,362205,"loot_bags","ground"],
["c_piece_of_clothing",-791085,363765,"loot_bags","ground"],
["c_piece_of_clothing",-791005,363735,"loot_bags","ground"],
["c_piece_of_clothing",-789614,346997,"loot_bags","ground"],
["c_piece_of_clothing",-788226,370223,"loot_bags","ground"],
["c_piece_of_clothing",-788121,369944,"loot_bags","ground"],
["c_piece_of_clothing",-787992,363523,"loot_bags","ground"],
["c_piece_of_clothing",-787682,370029,"loot_bags","ground"],
["c_piece_of_clothing",-786107,367931,"loot_bags","ground"],
["c_piece_of_clothing",-785770,369464,"loot_bags","ground"],
["c_piece_of_clothing",-784787,397440,"loot_bags","ground"],
["c_piece_of_clothing",-780415,341969,"loot_bags","ground"],
["c_piece_of_clothing",-780282,341565,"loot_bags","ground"],
["c_piece_of_clothing",-773301,330303,"loot_bags","ground"],
["c_piece_of_clothing",-773109,376448,"loot_bags","ground"],
["c_piece_of_clothing",-772111,359551,"loot_bags","ground"],
["c_piece_of_clothing",-770492,390579,"loot_bags","ground"],
["c_piece_of_clothing",-769364,337358,"loot_bags","ground"],
["c_piece_of_clothing",-768968,338398,"loot_bags","ground"],
["c_piece_of_clothing",-763270,369542,"loot_bags","ground"],
["c_piece_of_clothing",-762845,370160,"loot_bags","ground"],
["c_piece_of_clothing",-762684,369281,"loot_bags","ground"],
["c_piece_of_clothing",-762669,370098,"loot_bags","ground"],
["c_piece_of_clothing",-756204,363323,"loot_bags","ground"],
["c_pile_of_medical_supplies",-796839,366423,"loot_medical","ground"],
["c_pile_of_medical_supplies",-795310,366204,"loot_medical","ground"],
["c_pile_of_medical_supplies",-793798,369238,"loot_medical","ground"],
["c_pile_of_medical_supplies",-793189,373428,"loot_medical","ground"],
["c_pile_of_medical_supplies",-790855,349252,"loot_medical","ground"],
["c_pile_of_medical_supplies",-778258,315625,"loot_medical","ground"],
["c_pile_of_medical_supplies",-776180,358760,"loot_medical","ground"],
["c_pile_of_medical_supplies",-773307,373412,"loot_medical","ground"],
["c_premium_storage_box",-791816,362344,"loot_military","ground"],
["c_premium_storage_box",-791112,361101,"loot_military","ground"],
["c_premium_storage_box",-787800,364088,"loot_military","ground"],
["c_premium_storage_box",-784665,368920,"loot_military","ground"],
["c_premium_storage_box",-774755,360081,"loot_military","ground"],
["c_premium_storage_box",-773934,357738,"loot_military","ground"],
["c_premium_suitcase",-800548,372447,"loot_secure","ground"],
["c_premium_suitcase",-786976,363077,"loot_secure","ground"],
["c_premium_suitcase",-785224,369252,"loot_secure","ground"],
["c_premium_suitcase",-773165,357457,"loot_secure","ground"],
["c_premium_suitcase",-772961,329766,"loot_secure","ground"],
["c_premium_suitcase",-749227,394196,"loot_secure","ground"],
["c_premium_suitcase",-747987,391002,"loot_secure","ground"],
["c_premium_suitcase",-747115,392947,"loot_secure","ground"],
["c_premium_suitcase",-745199,393343,"loot_secure","ground"],
["c_small_safe",-805740,374403,"loot_secure","ground"],
["c_small_safe",-788217,362615,"loot_secure","ground"],
["c_small_safe",-788108,367247,"loot_secure","ground"],
["c_small_safe",-786393,368621,"loot_secure","ground"],
["c_small_safe",-773565,360346,"loot_secure","ground"],
["c_small_safe",-756690,363695,"loot_secure","ground"],
["c_small_safe",-744863,393387,"loot_secure","ground"],
["c_storage_box",-801556,372160,"loot_tools","ground"],
["c_storage_box",-800498,370424,"loot_tools","ground"],
["c_storage_box",-798325,375685,"loot_tools","ground"],
["c_storage_box",-795403,327066,"loot_tools","ground"],
["c_storage_box",-795237,328054,"loot_tools","ground"],
["c_storage_box",-794806,367718,"loot_tools","ground"],
["c_storage_box",-794273,378857,"loot_tools","ground"],
["c_storage_box",-792365,361881,"loot_tools","ground"],
["c_storage_box",-792298,322909,"loot_tools","ground"],
["c_storage_box",-789223,361420,"loot_tools","ground"],
["c_storage_box",-788490,318730,"loot_tools","ground"],
["c_storage_box",-787517,365438,"loot_tools","ground"],
["c_storage_box",-786200,370090,"loot_tools","ground"],
["c_storage_box",-786081,378264,"loot_tools","ground"],
["c_storage_box",-785203,375562,"loot_tools","ground"],
["c_storage_box",-783962,383686,"loot_tools","ground"],
["c_storage_box",-778030,359840,"loot_tools","ground"],
["c_storage_box",-774104,360425,"loot_tools","ground"],
["c_storage_box",-772582,376184,"loot_tools","ground"],
["c_storage_box",-769920,358860,"loot_tools","ground"],
["c_storage_box",-768688,370081,"loot_tools","ground"],
["c_storage_box",-768013,325316,"loot_tools","ground"],
["c_storage_box",-765902,379465,"loot_tools","ground"],
["c_storage_box",-764000,369522,"loot_tools","ground"],
["c_storage_box",-763223,342968,"loot_tools","ground"],
["c_storage_box",-759497,362387,"loot_tools","ground"],
["c_storage_box",-757735,342173,"loot_tools","ground"],
["c_storage_box",-756340,361806,"loot_tools","ground"],
["c_storage_box",-752472,373804,"loot_tools","ground"],
["c_tool_cabinet",-803449,366950,"loot_tools","ground"],
["c_tool_cabinet",-800318,376087,"loot_tools","ground"],
["c_tool_cabinet",-793071,362452,"loot_tools","ground"],
["c_tool_cabinet",-792848,360098,"loot_tools","ground"],
["c_tool_cabinet",-792448,363461,"loot_tools","ground"],
["c_tool_cabinet",-792317,361137,"loot_tools","ground"],
["c_tool_cabinet",-790243,365932,"loot_tools","ground"],
["c_tool_cabinet",-790199,321325,"loot_tools","ground"],
["c_tool_cabinet",-789047,359721,"loot_tools","ground"],
["c_tool_cabinet",-787060,364640,"loot_tools","ground"],
["c_tool_cabinet",-786966,364457,"loot_tools","ground"],
["c_tool_cabinet",-786690,368540,"loot_tools","ground"],
["c_tool_cabinet",-785041,379139,"loot_tools","ground"],
["c_tool_cabinet",-780345,337141,"loot_tools","ground"],
["c_tool_cabinet",-778588,335606,"loot_tools","ground"],
["c_tool_cabinet",-776679,336181,"loot_tools","ground"],
["c_tool_cabinet",-774880,360250,"loot_tools","ground"],
["c_tool_cabinet",-771670,339703,"loot_tools","ground"],
["c_tool_cabinet",-770165,370258,"loot_tools","ground"],
["c_tool_cabinet",-768541,344181,"loot_tools","ground"],
["c_tool_cabinet",-765582,367640,"loot_tools","ground"],
["c_tool_cabinet",-764618,373352,"loot_tools","ground"],
["c_tool_cabinet",-762563,373088,"loot_tools","ground"],
["c_tool_cabinet",-757817,382350,"loot_tools","ground"],
["c_tool_cabinet",-753844,347411,"loot_tools","ground"],
["c_travel_bag",-798404,332086,"loot_bags","ground"],
["c_travel_bag",-793834,368998,"loot_bags","ground"],
["c_travel_bag",-792708,357002,"loot_bags","ground"],
["c_travel_bag",-792287,354785,"loot_bags","ground"],
["c_travel_bag",-790074,317819,"loot_bags","ground"],
["c_travel_bag",-788630,368270,"loot_bags","ground"],
["c_travel_bag",-785467,398852,"loot_bags","ground"],
["c_travel_bag",-784386,378656,"loot_bags","ground"],
["c_travel_bag",-783760,386056,"loot_bags","ground"],
["c_travel_bag",-778074,336791,"loot_bags","ground"],
["c_travel_bag",-774744,369590,"loot_bags","ground"],
["c_travel_bag",-773466,376268,"loot_bags","ground"],
["c_travel_bag",-772761,339432,"loot_bags","ground"],
["c_travel_bag",-772653,327821,"loot_bags","ground"],
["c_travel_bag",-765963,386660,"loot_bags","ground"],
["c_travel_bag",-765011,343660,"loot_bags","ground"],
["c_travel_bag",-764129,335356,"loot_bags","ground"],
["c_travel_bag",-762630,338360,"loot_bags","ground"],
["c_travel_bag",-761311,335210,"loot_bags","ground"],
["c_travel_bag",-760848,338669,"loot_bags","ground"],
["c_travel_bag",-755384,343463,"loot_bags","ground"],
["c_weapon_crates",-795047,365334,"loot_military","ground"],
["c_weapon_crates",-793014,370445,"loot_military","ground"],
["c_weapon_crates",-775123,335243,"loot_military","ground"],
["c_weapon_crates",-774060,335463,"loot_military","ground"],
["code_room",-776416,318866,"locations","ground"],
["code_room",-764581,378177,"locations","ground"],
["decoding_station",-795063,325240,"locations","ground"],
["decoding_station",-793222,339984,"locations","ground"],
["decoding_station",-791713,355360,"locations","ground"],
["decoding_station",-791633,338408,"locations","ground"],
["decoding_station",-783804,374795,"locations","ground"],
["decoding_station",-779192,321558,"locations","ground"],
["decoding_station",-777415,335900,"locations","ground"],
["decoding_station",-777304,335856,"locations","ground"],
["decoding_station",-775248,334145,"locations","ground"],
["decoding_station",-775149,334724,"locations","ground"],
["decoding_station",-768914,372173,"locations","ground"],
["decoding_station",-768795,372130,"locations","ground"],
["decoding_station",-763928,383953,"locations","ground"],
["decoding_station",-759538,362561,"locations","ground"],
["decoding_station",-759478,362670,"locations","ground"],
["decoding_station",-755966,347366,"locations","ground"],
["decoding_station",-749455,393775,"locations","ground"],
["recon",-752496,395697,"locations","ground"],
["zipline",-789366,394934,"locations","ground"],
["extract_conditional",-800413,330475,"extraction","ground"],
["extract_conditional",-783016,399820,"extraction","ground"],
["extract_paid",-755643,353097,"extraction","ground"],
["extract_random",-764017,327685,"extraction","ground"],
["extract_random",-763825,319398,"extraction","ground"],
["extract_random",-754590,402175,"extraction","ground"],
["extract_random",-728566,388701,"extraction","ground"],
["fishing_zone",-767430,344120,"locations","ground"],
["fishing_zone",-758070,343340,"locations","ground"],
["fishing_zone",-754860,344820,"locations","ground"],
["high_value",-795202,336908,"locations","ground"],
["high_value",-794561,334916,"locations","ground"],
["high_value",-793178,339025,"locations","ground"],
["high_value",-791073,336382,"locations","ground"],
["high_value",-790849,366121,"locations","ground"],
["high_value",-790763,365763,"locations","ground"],
["high_value",-789231,369040,"locations","ground"],
["high_value",-788992,362091,"locations","ground"],
["high_value",-788522,368873,"locations","ground"],
["high_value",-787862,361204,"locations","ground"],
["high_value",-786723,367856,"locations","ground"],
["high_value",-786078,368772,"locations","ground"],
["high_value",-780834,341233,"locations","ground"],
["high_value",-777011,336496,"locations","ground"],
["high_value",-774580,335000,"locations","ground"],
["high_value",-771493,339618,"locations","ground"],
["high_value",-763738,368926,"locations","ground"],
["high_value",-763657,369631,"locations","ground"],
["high_value",-763271,368626,"locations","ground"],
["high_value",-762825,371314,"locations","ground"],
["high_value",-757251,363967,"locations","ground"],
["high_value",-751856,396171,"locations","ground"],
["high_value",-749709,393701,"locations","ground"],
["high_value",-745316,390949,"locations","ground"],
["high_value",-745112,392255,"locations","ground"],
["c_server",-791236,364475,"loot_tech","ground"],
["c_drawer",-789641,369477,"loot_tools","ground"],
["c_locker",-794330,354045,"loot_tools","ground"],
["c_locker",-794231,354010,"loot_tools","ground"],
["c_locker",-785532,367670,"loot_tools","ground"],
["c_locker",-785516,366868,"loot_tools","ground"],
["c_server",-788507,365561,"loot_tech","ground"],
["keycard_room",-795295,337070,"locations","ground"],
["keycard_room",-791175,362417,"locations","ground"],
["keycard_room",-788169,363839,"locations","ground"],
["keycard_room",-787956,363551,"locations","ground"],
["keycard_room",-787687,369794,"locations","ground"],
["keycard_room",-785997,367598,"locations","ground"],
["keycard_room",-778212,349711,"locations","ground"],
["keycard_room",-773602,330002,"locations","ground"],
["keycard_room",-773382,330605,"locations","ground"],
["keycard_room",-770125,358447,"locations","ground"],
["keycard_room",-769213,337914,"locations","ground"],
["keycard_room",-762899,369510,"locations","ground"],
["keycard_room",-756485,363180,"locations","ground"],
["keycard_room",-749548,394536,"locations","ground"],
["keycard_room",-744912,392950,"locations","ground"],
["c_locker",-801085,371662,"loot_tools","ground"],
["c_locker",-801001,371632,"loot_tools","ground"],
["mandel_brick",-791472,338452,"locations","ground"],
["mandel_brick",-781762,355072,"locations","ground"],
["mandel_brick",-775001,334664,"locations","ground"],
["mandel_brick",-773295,373252,"locations","ground"],
["mandel_brick",-773278,372426,"locations","ground"],
["mandel_brick",-756101,347166,"locations","ground"],
["mandel_brick",-756034,347266,"locations","ground"],
["mandel_brick",-749970,393955,"locations","ground"],
["zipline",-790162,385997,"locations","ground"],
["zipline",-788227,387801,"locations","ground"],
["player_spawn",-797262,343696,"extraction","ground"],
["player_spawn",-792895,322646,"extraction","ground"],
["player_spawn",-789079,342271,"extraction","ground"],
["player_spawn",-785750,320446,"extraction","ground"],
["player_spawn",-781641,339590,"extraction","ground"],
["player_spawn",-776420,368618,"extraction","ground"],
["player_spawn",-775414,393387,"extraction","ground"],
["player_spawn",-774493,351299,"extraction","ground"],
["player_spawn",-773979,330900,"extraction","ground"],
["player_spawn",-770760,346414,"extraction","ground"],
["player_spawn",-770304,383310,"extraction","ground"],
["player_spawn",-768109,357614,"extraction","ground"],
["player_spawn",-764405,318547,"extraction","ground"],
["player_spawn",-761036,338031,"extraction","ground"],
["player_spawn",-758430,379053,"extraction","ground"],
["player_spawn",-756522,351116,"extraction","ground"],
["player_spawn",-753189,399668,"extraction","ground"],
["player_spawn",-752494,383579,"extraction","ground"],
["player_spawn",-748275,369571,"extraction","ground"],
["player_spawn",-731609,392283,"extraction","ground"],
["boss",-785405,367549,"locations","ground"],
["recon",-788296,362628,"locations","ground"],
["recon",-775247,335882,"locations","ground"],
["c_safe",-785547,368524,"loot_secure","ground"],
["c_safe",-784837,368252,"loot_secure","ground"],
["c_safe",-764339,370219,"loot_secure","ground"],
["c_safe",-788020,364240,"loot_secure","ground"],
["extract",-799425,377562,"extraction","ground"],
["extract",-799207,377435,"extraction","ground"],
["zipline",-790185,386015,"locations","ground"],
["zipline",-789117,388700,"locations","ground"],
["zipline",-788219,387794,"locations","ground"],
["zipline",-772286,390609,"locations","ground"],
["zipline",-772277,390614,"locations","ground"],
["zipline",-770676,387924,"locations","ground"],
["zipline",-770674,387913,"locations","ground"],
["zipline",-768692,354514,"locations","ground"],
["zipline",-768689,354521,"locations","ground"],
["zipline",-767215,361082,"locations","ground"],
["zipline",-767210,361085,"locations","ground"],
["c_drawer",-788130,367941,"loot_tools","ground"],
["c_drawer",-787928,370316,"loot_tools","ground"],
["c_drawer",-787620,366270,"loot_tools","ground"],
["c_drawer",-784992,367740,"loot_tools","ground"],
["c_drawer",-776354,329832,"loot_tools","ground"],
["c_drawer",-747953,389951,"loot_tools","ground"],
["c_locker",-780653,341946,"loot_tools","ground"],
["c_locker",-780244,341831,"loot_tools","ground"],
["c_locker",-769106,337729,"loot_tools","ground"],
["c_locker",-764607,368750,"loot_tools","ground"],
["c_locker",-764260,370626,"loot_tools","ground"],
["c_locker",-756622,363412,"loot_tools","ground"],
["c_server",-795696,337055,"loot_tech","ground"],
["c_server",-791038,362441,"loot_tech","ground"],
["c_server",-790908,362393,"loot_tech","ground"],
["c_server",-790759,362479,"loot_tech","ground"],
["c_server",-789422,360893,"loot_tech","ground"],
["c_server",-777870,360746,"loot_tech","ground"],
["c_server",-763609,370418,"loot_tech","ground"],
["c_server",-763362,369605,"loot_tech","ground"],
["c_server",-763332,369739,"loot_tech","ground"],
["wire_fence",-793542,363889,"locations","ground"],
["wire_fence",-790385,330602,"locations","ground"],
["wire_fence",-785292,368863,"locations","ground"],
["wire_fence",-764585,372897,"locations","ground"],
["wire_fence",-761644,371908,"locations","ground"],
["c_locker",-756614,363445,"loot_tools","ground"],
["c_bird_nest",-783521,357980,"loot_bags","f1"],
["c_bird_nest",-766574,361542,"loot_bags","f1"],
["c_bird_nest",-764725,351449,"loot_bags","f1"],
["c_briefcase",-769330,353240,"loot_bags","f1"],
["c_climbing_bag",-786600,364520,"loot_bags","f1"],
["c_courier_carton",-785690,364570,"loot_bags","f1"],
["c_courier_carton",-781040,360990,"loot_bags","f1"],
["c_field_supply_box",-778698,362478,"loot_military","f1"],
["c_field_supply_box",-776440,360410,"loot_military","f1"],
["c_field_supply_box",-767042,344820,"loot_military","f1"],
["c_piece_of_clothing",-772111,359551,"loot_bags","f1"],
["c_small_safe",-773565,360346,"loot_secure","f1"],
["c_storage_box",-774104,360425,"loot_tools","f1"],
["c_storage_box",-763223,342968,"loot_tools","f1"],
["c_tool_cabinet",-774880,360250,"loot_tools","f1"],
["c_tool_cabinet",-768541,344181,"loot_tools","f1"],
["c_travel_bag",-765011,343660,"loot_bags","f1"],
["fishing_zone",-767430,344120,"locations","f1"],
["mandel_brick",-781762,355072,"locations","f1"],
["player_spawn",-774493,351299,"extraction","f1"],
["player_spawn",-770760,346414,"extraction","f1"],
["zipline",-768689,354521,"locations","f1"],
["zipline",-767215,361082,"locations","f1"],
["c_ammo_crate",-792700,359936,"loot_military","f2"],
["c_ammo_crate",-791350,357498,"loot_military","f2"],
["c_ammo_crate",-788032,358997,"loot_military","f2"],
["c_bird_nest",-793780,358347,"loot_bags","f2"],
["c_briefcase",-791564,364014,"loot_bags","f2"],
["c_climbing_bag",-791564,363872,"loot_bags","f2"],
["c_climbing_bag",-789135,370217,"loot_bags","f2"],
["c_computer",-791533,364151,"loot_tech","f2"],
["c_computer_case",-790645,364192,"loot_tech","f2"],
["c_computer_case",-790605,364312,"loot_tech","f2"],
["c_computer_case",-789527,365149,"loot_tech","f2"],
["c_computer_case",-787953,368058,"loot_tech","f2"],
["c_computer_case",-786860,370311,"loot_tech","f2"],
["c_courier_carton",-784415,367914,"loot_bags","f2"],
["c_flight_case",-795408,364975,"loot_military","f2"],
["c_flight_case",-794315,369059,"loot_military","f2"],
["c_hidden_stash",-792144,368003,"loot_secure","f2"],
["c_large_weapon_crate",-791924,362957,"loot_military","f2"],
["c_large_weapon_crate",-790789,364102,"loot_military","f2"],
["c_military_med_kit",-788764,368741,"loot_medical","f2"],
["c_military_med_kit",-787831,363567,"loot_medical","f2"],
["c_military_med_kit",-787242,363708,"loot_medical","f2"],
["c_piece_of_clothing",-795800,364585,"loot_bags","f2"],
["c_piece_of_clothing",-791085,363765,"loot_bags","f2"],
["c_piece_of_clothing",-791005,363735,"loot_bags","f2"],
["c_piece_of_clothing",-788121,369944,"loot_bags","f2"],
["c_piece_of_clothing",-787992,363523,"loot_bags","f2"],
["c_piece_of_clothing",-786107,367931,"loot_bags","f2"],
["c_piece_of_clothing",-785770,369464,"loot_bags","f2"],
["c_pile_of_medical_supplies",-795310,366204,"loot_medical","f2"],
["c_pile_of_medical_supplies",-793798,369238,"loot_medical","f2"],
["c_premium_storage_box",-791816,362344,"loot_military","f2"],
["c_premium_suitcase",-785224,369252,"loot_secure","f2"],
["c_storage_box",-789223,361420,"loot_tools","f2"],
["c_storage_box",-786200,370090,"loot_tools","f2"],
["c_tool_cabinet",-793071,362452,"loot_tools","f2"],
["c_tool_cabinet",-792448,363461,"loot_tools","f2"],
["c_tool_cabinet",-792317,361137,"loot_tools","f2"],
["c_tool_cabinet",-789047,359721,"loot_tools","f2"],
["c_tool_cabinet",-786966,364457,"loot_tools","f2"],
["c_travel_bag",-793834,368998,"loot_bags","f2"],
["c_server",-791236,364475,"loot_tech","f2"],
["c_drawer",-789641,369477,"loot_tools","f2"],
["c_locker",-785532,367670,"loot_tools","f2"],
["c_locker",-785516,366868,"loot_tools","f2"],
["c_server",-788507,365561,"loot_tech","f2"],
["keycard_room",-788169,363839,"locations","f2"],
["keycard_room",-787687,369794,"locations","f2"],
["wire_fence",-793542,363889,"locations","f2"],
["c_bird_nest",-795083,365620,"loot_bags","f3"],
["c_briefcase",-788499,369739,"loot_bags","f3"],
["c_briefcase",-786583,368204,"loot_bags","f3"],
["c_briefcase",-785835,368374,"loot_bags","f3"],
["c_briefcase",-785566,367623,"loot_bags","f3"],
["c_briefcase",-785085,368268,"loot_bags","f3"],
["c_computer",-790567,362052,"loot_tech","f3"],
["c_computer",-785338,368240,"loot_tech","f3"],
["c_computer_case",-790770,363922,"loot_tech","f3"],
["c_computer_case",-790313,363157,"loot_tech","f3"],
["c_computer_case",-789173,368178,"loot_tech","f3"],
["c_computer_case",-788449,363326,"loot_tech","f3"],
["c_computer_case",-788202,362999,"loot_tech","f3"],
["c_computer_case",-788145,362193,"loot_tech","f3"],
["c_computer_case",-787936,363364,"loot_tech","f3"],
["c_courier_carton",-793781,369110,"loot_bags","f3"],
["c_large_weapon_crate",-785253,367224,"loot_military","f3"],
["c_large_weapon_crate",-784900,365779,"loot_military","f3"],
["c_piece_of_clothing",-794597,367653,"loot_bags","f3"],
["c_piece_of_clothing",-791131,362205,"loot_bags","f3"],
["c_piece_of_clothing",-788226,370223,"loot_bags","f3"],
["c_piece_of_clothing",-787682,370029,"loot_bags","f3"],
["c_premium_storage_box",-784665,368920,"loot_military","f3"],
["c_small_safe",-788217,362615,"loot_secure","f3"],
["c_small_safe",-786393,368621,"loot_secure","f3"],
["c_storage_box",-794806,367718,"loot_tools","f3"],
["c_storage_box",-792365,361881,"loot_tools","f3"],
["c_tool_cabinet",-792848,360098,"loot_tools","f3"],
["c_tool_cabinet",-790243,365932,"loot_tools","f3"],
["c_weapon_crates",-795047,365334,"loot_military","f3"],
["c_weapon_crates",-793014,370445,"loot_military","f3"],
["high_value",-790849,366121,"locations","f3"],
["high_value",-790763,365763,"locations","f3"],
["high_value",-789231,369040,"locations","f3"],
["high_value",-788992,362091,"locations","f3"],
["high_value",-788522,368873,"locations","f3"],
["high_value",-787862,361204,"locations","f3"],
["high_value",-786723,367856,"locations","f3"],
["high_value",-786078,368772,"locations","f3"],
["keycard_room",-791175,362417,"locations","f3"],
["keycard_room",-787956,363551,"locations","f3"],
["keycard_room",-785997,367598,"locations","f3"],
["boss",-785405,367549,"locations","f3"],
["recon",-788296,362628,"locations","f3"],
["c_safe",-785547,368524,"loot_secure","f3"],
["c_safe",-784837,368252,"loot_secure","f3"],
["c_drawer",-787928,370316,"loot_tools","f3"],
["c_drawer",-784992,367740,"loot_tools","f3"],
["c_server",-791038,362441,"loot_tech","f3"],
["c_server",-790908,362393,"loot_tech","f3"],
["c_server",-790759,362479,"loot_tech","f3"],
["wire_fence",-785292,368863,"locations","f3"]
];


  /* ---------- i18n (all strings via DFT.t("map.*")) ---------- */

  /* DFT.t() returns the key itself when a string is missing; fall back
     to the raw type id so a missing translation never shows a key. */
  function nameFor(type) {
    var key = "map.names." + type;
    var s = DFT.t(key);
    return s === key ? type : s;
  }

  function groupName(group) {
    var key = "map.groups." + group;
    var s = DFT.t(key);
    return s === key ? group : s;
  }

  function floorName(floor) {
    var key = "map.floors." + floor;
    var s = DFT.t(key);
    return s === key ? floor : s;
  }

  function isFa() { return DFT.lang === "fa"; }

  /* ---------- state ---------- */

  var valuableOnly = false;
  var routeMode = false;
  var routePts = [];
  var routeLine = null;
  var routeWpMarkers = [];
  var currentFloor = "ground";
  var groupOn = {};
  var switchingFloor = false; // guards groupOn while setFloor moves layers
  var markerObjs = [];
  var map = null;
  var dimRect = null;
  var planLayer = null;
  var floorGroups = {}; // floor -> group -> layerGroup
  var layerControl = null;
  var layerToGroup = new Map();

  var GROUPS = ["extraction", "locations", "loot_secure", "loot_tech",
    "loot_military", "loot_medical", "loot_tools", "loot_bags"];
  var FLOORS = ["ground", "f1", "f2", "f3", "f4"];

  /* ---------- map setup ---------- */

  function iconFor(type) {
    var r = ICONS[type];
    var k = 0.5;
    var w = Math.round(r[2] * k);
    var h = Math.round(r[3] * k);
    var div = document.createElement("div");
    div.className = "mk";
    div.style.width = w + "px";
    div.style.height = h + "px";
    div.style.backgroundImage = "url(" + SPRITE + ")";
    div.style.backgroundSize = (431 * k) + "px " + (520 * k) + "px";
    div.style.backgroundPosition = (-r[0] * k) + "px " + (-r[1] * k) + "px";
    return L.divIcon({
      className: "",
      html: div,
      iconSize: [w, h],
      iconAnchor: [Math.round(w / 2), Math.round(h / 2)]
    });
  }

  function popupContent(type, floor) {
    var box = document.createElement("div");
    box.appendChild(DFT.el("b", null, nameFor(type)));
    box.appendChild(document.createElement("br"));
    var code = DFT.el("span", null, type);
    code.style.color = "#666";
    box.appendChild(code);
    if (floor !== "ground") {
      box.appendChild(document.createElement("br"));
      box.appendChild(document.createTextNode(
        DFT.t("map.indoor") + " \u2014 " + floorName(floor)));
    }
    return box;
  }

  function buildMarkers() {
    FLOORS.forEach(function (f) { floorGroups[f] = {}; });
    MARKERS.forEach(function (r, i) {
      var type = r[0], lat = r[1], lng = r[2], group = r[3], floor = r[4];
      if (!floorGroups[floor]) floorGroups[floor] = {};
      if (!floorGroups[floor][group]) floorGroups[floor][group] = L.layerGroup();
      var m = L.marker([lat, lng], { icon: iconFor(type) });
      m._vtype = type;
      m._vgroup = floorGroups[floor][group];
      m.bindPopup(function () { return popupContent(type, floor); });
      m.on("click", function (e) {
        if (routeMode) {
          addWaypoint(m.getLatLng());
          if (e.originalEvent) e.originalEvent.stopPropagation();
        }
      });
      floorGroups[floor][group].addLayer(m);
      markerObjs[i] = m;
    });
  }

  /* ---------- layer control (rebuilt on language / floor change) ---------- */

  function groupCount(floor, group) {
    var n = 0;
    MARKERS.forEach(function (r) {
      if (r[4] === floor && r[3] === group &&
        (!valuableOnly || VALUABLE.has(r[0]))) n++;
    });
    return n;
  }

  function buildLayerControl() {
    if (layerControl) map.removeControl(layerControl);
    var overlays = {};
    GROUPS.forEach(function (g) {
      var lg = floorGroups[currentFloor][g];
      if (lg) {
        overlays[groupName(g) + " (" + groupCount(currentFloor, g) + ")"] = lg;
        layerToGroup.set(lg, g);
      }
    });
    overlays[DFT.t("map.plan")] = planLayer;
    layerControl = L.control.layers(null, overlays,
      { collapsed: false, position: "bottomleft" }).addTo(map);
  }

  /* ---------- floor switcher ---------- */

  function updateFloorButtons() {
    document.querySelectorAll(".floorctl button").forEach(function (b) {
      var f = b.getAttribute("data-floor");
      b.classList.toggle("on", f === currentFloor);
      b.textContent = "";
      b.appendChild(document.createTextNode(floorName(f) + " "));
      b.appendChild(DFT.el("span", "ct", "(" + FLOOR_COUNT[f] + ")"));
    });
  }

  function setFloor(f) {
    currentFloor = f;
    switchingFloor = true;
    Object.keys(floorGroups).forEach(function (fl) {
      Object.keys(floorGroups[fl]).forEach(function (g) {
        map.removeLayer(floorGroups[fl][g]);
      });
    });
    GROUPS.forEach(function (g) {
      if (groupOn[g] && floorGroups[f][g]) map.addLayer(floorGroups[f][g]);
    });
    switchingFloor = false;
    planLayer.clearLayers();
    (OVERLAYS[f] || []).forEach(function (o) {
      L.imageOverlay(o.url,
        [[o.bounds[0][0], o.bounds[0][1]], [o.bounds[1][0], o.bounds[1][1]]],
        { opacity: 0.9 }).addTo(planLayer);
    });
    if (f === "ground") {
      map.removeLayer(dimRect);
      map.removeLayer(planLayer);
    } else {
      dimRect.addTo(map);
      planLayer.addTo(map);
    }
    buildLayerControl();
    updateFloorButtons();
  }

  function addFloorControl() {
    var floorCtl = L.control({ position: "bottomright" });
    floorCtl.onAdd = function () {
      var d = L.DomUtil.create("div", "floorctl");
      d.appendChild(DFT.el("div", "ft", DFT.t("map.floor")));
      FLOORS.forEach(function (f) {
        var b = document.createElement("button");
        b.type = "button";
        b.setAttribute("data-floor", f);
        b.addEventListener("click", function () { setFloor(f); });
        d.appendChild(b);
      });
      L.DomEvent.disableClickPropagation(d);
      L.DomEvent.disableScrollPropagation(d);
      return d;
    };
    floorCtl.addTo(map);
  }

  /* ---------- search ---------- */

  var searchBox = null;
  var resultsBox = null;

  function typeSearchText(type) {
    // "c_bird_nest" -> "bird nest": lets an English query match while
    // the UI is Persian (the other language's display name is not
    // available through DFT.t, so the type id is the cross-language key).
    return type.replace(/^c_/, "").replace(/_/g, " ");
  }

  function renderSearch() {
    if (!searchBox || !resultsBox) return;
    var q = searchBox.value.trim().toLowerCase();
    if (!q) {
      resultsBox.style.display = "none";
      resultsBox.textContent = "";
      return;
    }
    var hits = [];
    MARKERS.forEach(function (r, i) {
      var nm = nameFor(r[0]).toLowerCase();
      var typed = typeSearchText(r[0]);
      if (nm.indexOf(q) !== -1 || typed.indexOf(q) !== -1 ||
        r[0].indexOf(q) !== -1) hits.push(i);
    });
    hits = hits.slice(0, 30);
    resultsBox.textContent = "";
    if (!hits.length) {
      resultsBox.appendChild(DFT.el("div", "nr", DFT.t("map.no_results")));
    } else {
      hits.forEach(function (i) {
        var r = MARKERS[i];
        var row = document.createElement("div");
        row.setAttribute("data-i", String(i));
        row.appendChild(document.createTextNode(nameFor(r[0]) + " "));
        row.appendChild(DFT.el("span", "fl",
          floorName(r[4]) + " \u00b7 " + r[0]));
        resultsBox.appendChild(row);
      });
    }
    resultsBox.style.display = "block";
  }

  function wireSearch() {
    searchBox = document.getElementById("search");
    resultsBox = document.getElementById("results");
    searchBox.addEventListener("input", renderSearch);
    searchBox.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        var first = resultsBox.querySelector("div[data-i]");
        if (first) first.click();
      }
    });
    resultsBox.addEventListener("click", function (e) {
      var row = e.target.closest("div[data-i]");
      if (!row) return;
      var i = parseInt(row.getAttribute("data-i"), 10);
      var r = MARKERS[i];
      resultsBox.style.display = "none";
      searchBox.blur();
      if (r[4] !== currentFloor) setFloor(r[4]);
      if (!groupOn[r[3]] && floorGroups[r[4]][r[3]]) {
        groupOn[r[3]] = true;
        map.addLayer(floorGroups[r[4]][r[3]]);
        buildLayerControl();
      }
      map.flyTo([r[1], r[2]], 3, { duration: 0.8 });
      setTimeout(function () { markerObjs[i].openPopup(); }, 900);
    });
    document.addEventListener("click", function (e) {
      if (!e.target.closest(".map-card")) resultsBox.style.display = "none";
    });
  }

  /* ---------- route drawing ---------- */

  // Map units are game centimeters: 100 units = 1 m (calibrated against
  // published spawn-to-vault distances: 180-220 / 280-320 / 350-400 / 420-480 m)
  function fmtNum(n) {
    if (!isFa()) return String(n);
    return String(n).replace(/\d/g, function (d) { return "\u06f0\u06f1\u06f2\u06f3\u06f4\u06f5\u06f6\u06f7\u06f8\u06f9"[d]; });
  }

  function fmtDist(m) {
    if (m >= 1000) {
      var s = String(Math.round(m / 1000 * 100) / 100);
      return fmtNum(s) + (isFa() ? " \u06a9\u06cc\u0644\u0648\u0645\u062a\u0631" : " km");
    }
    return fmtNum(Math.round(m)) + (isFa() ? " \u0645\u062a\u0631" : " m");
  }

  function routeDistance() {
    var total = 0;
    for (var i = 1; i < routePts.length; i++) {
      total += Math.hypot(routePts[i].lat - routePts[i - 1].lat,
        routePts[i].lng - routePts[i - 1].lng);
    }
    return total / 100;
  }

  function updateRoutePanel() {
    var info = document.getElementById("routeInfo");
    if (!info) return;
    info.textContent = fmtNum(routePts.length) + " " + DFT.t("map.points") +
      " \u00b7 " + DFT.t("map.distance") + " " + fmtDist(routeDistance());
    document.getElementById("routeBar").style.display = routeMode ? "block" : "none";
    document.getElementById("routeBtn").classList.toggle("on", routeMode);
  }

  function wpIcon(n) {
    var div = document.createElement("div");
    div.className = "wp";
    div.style.width = "26px";
    div.style.height = "26px";
    div.style.lineHeight = "22px";
    div.style.fontSize = "13px";
    div.textContent = fmtNum(n);
    return L.divIcon({
      className: "",
      html: div,
      iconSize: [26, 26],
      iconAnchor: [13, 13]
    });
  }

  function rebuildRoute() {
    if (routeLine) { map.removeLayer(routeLine); routeLine = null; }
    routeWpMarkers.forEach(function (w) { map.removeLayer(w); });
    routeWpMarkers = [];
    if (routePts.length) {
      routeLine = L.polyline(routePts,
        { color: "#ffd76a", weight: 4, opacity: 0.95 }).addTo(map);
      routePts.forEach(function (p, idx) {
        var w = L.marker(p, { icon: wpIcon(idx + 1) });
        w.on("click", function (e) {
          routePts.splice(idx, 1);
          rebuildRoute();
          if (e.originalEvent) e.originalEvent.stopPropagation();
        });
        w.addTo(map);
        routeWpMarkers.push(w);
      });
    }
    updateRoutePanel();
  }

  function addWaypoint(ll) {
    routePts.push(L.latLng(ll.lat, ll.lng));
    rebuildRoute();
  }

  function setRouteMode(on) {
    routeMode = on;
    updateRoutePanel();
  }

  function wireRoute() {
    map.on("click", function (e) { if (routeMode) addWaypoint(e.latlng); });
    document.getElementById("routeBtn").addEventListener("click",
      function () { setRouteMode(!routeMode); });
    document.getElementById("undoBtn").addEventListener("click",
      function () { routePts.pop(); rebuildRoute(); });
    document.getElementById("clearRouteBtn").addEventListener("click",
      function () { routePts = []; rebuildRoute(); setRouteMode(false); });
    document.getElementById("doneRouteBtn").addEventListener("click",
      function () { setRouteMode(false); });
  }

  /* ---------- valuable-only filter ---------- */

  function applyValuable() {
    markerObjs.forEach(function (m) {
      if (!m) return;
      if (valuableOnly) {
        if (!VALUABLE.has(m._vtype)) m._vgroup.removeLayer(m);
      } else {
        m._vgroup.addLayer(m);
      }
    });
    buildLayerControl();
    document.getElementById("valBtn").classList.toggle("on", valuableOnly);
  }

  /* ---------- language change (site shell owns the toggle) ---------- */

  function onLanguageChange() {
    buildLayerControl();
    updateFloorButtons();
    updateRoutePanel();
    renderSearch();
  }

  /* ---------- init ---------- */

  /* Load the tile config, then build the map. On failure (offline
     with nothing cached) show an error box instead of a grey pane. */
  function init() {
    DFT.fetchFeed("map-tiles").then(function (result) {
      var data = result.data;
      if (!data || !data.tile_template || !data.sprite || !data.overlays) {
        var box = document.getElementById("map");
        box.textContent = "";
        box.appendChild(DFT.stateBox("error", "map.error_title", "map.error_body", true));
        return;
      }
      TILE = data.tile_template;
      SPRITE = data.sprite;
      OVERLAYS = data.overlays;
      initMap();
    });
  }

  function initMap() {
    GROUPS.forEach(function (g) { groupOn[g] = true; });

    var crs = L.extend({}, L.CRS.Simple, {
      transformation: new L.Transformation(TRANS[0], TRANS[1], TRANS[2], TRANS[3])
    });
    map = L.map("map", {
      crs: crs,
      minZoom: -5,
      maxZoom: 12,
      maxBounds: BOUNDS,
      maxBoundsViscosity: 0.8,
      zoomControl: true,
      attributionControl: false
    });
    L.tileLayer(TILE, {
      tileSize: 512,
      minZoom: -5,
      maxZoom: 12,
      minNativeZoom: 0,
      maxNativeZoom: 4,
      bounds: BOUNDS,
      noWrap: true
    }).addTo(map);
    map.fitBounds(BOUNDS);

    // Dim pane for indoor floors (tiles dimmed, plan + markers stay bright)
    dimRect = L.rectangle(BOUNDS, {
      interactive: false,
      color: "transparent",
      fillColor: "#000",
      fillOpacity: 0.38,
      weight: 0
    });
    planLayer = L.layerGroup();

    buildMarkers();

    map.on("overlayadd", function (e) {
      if (switchingFloor) return;
      var g = layerToGroup.get(e.layer);
      if (g) groupOn[g] = true;
    });
    map.on("overlayremove", function (e) {
      if (switchingFloor) return;
      var g = layerToGroup.get(e.layer);
      if (g) groupOn[g] = false;
    });

    addFloorControl();
    wireSearch();
    wireRoute();

    document.getElementById("fitBtn").addEventListener("click",
      function () { map.fitBounds(BOUNDS); });
    document.getElementById("valBtn").addEventListener("click",
      function () { valuableOnly = !valuableOnly; applyValuable(); });

    setFloor("ground");
    updateRoutePanel();
    DFT.onLanguageChange = onLanguageChange;
  }

  document.addEventListener("DOMContentLoaded", function () {
    DFT.ready.then(init);
  });
})();
