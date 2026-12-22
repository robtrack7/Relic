import type { FixtureEntity } from "../types";

/**
 * The people, drowned things and watchers of Ironshore beyond the canon
 * frames: three more player characters, the saga's named NPCs, the Greyhaven
 * and Valemark cast, and the creatures of the sea and the Spire.
 */
export const CHARACTERS: readonly FixtureEntity[] = [
  // ——— Player characters ———
  {
    key: "sabeth-ruun", kind: "character", name: "Sabeth Ruun", maturity: "ink", pc: { player: "Priya" },
    body: "A tide-priest of the Chapel of the Tides, sent to Greyhaven to read the water for the dead. She joined the campaign in Session 1, when the harbour was closed and nobody would say why.\n\nShe has prayed over the Tide Bell and heard it answer, and she has not yet told the table how it sounded.",
    fields: {
      role: "Tide-priest", ancestry: "Human", pronouns: "she/her", ruleset: "5e",
      level: 4, ac: 16, hp: 30, speed: "30 ft", initiative: "+1",
      str: 10, dex: 12, con: 14, int: 10, wis: 17, cha: 13,
      saves: "Wis +5, Cha +3", skills: "Insight +5, Religion +4, Persuasion +3", senses: "passive Perception 13", languages: "Common, Old Norfell, Sea Cant",
      attacks: "**Mace** +4, 1d6 + 2 bludgeoning\n**Sling** +3, 30/120 ft, 1d4 + 1 bludgeoning",
      traits: "**Channel Divinity** (1/rest) turn the undead or a sea-wight\n**Tide Sense** advantage on checks against undertow and drowning",
      spells: "**Cantrips:** Sacred Flame, Guidance, Light\n**1st (4):** Bless, Healing Word, Shield of Faith\n**2nd (3):** Lesser Restoration, Spiritual Weapon",
      resources: "Hit dice 4d8 · Spell slots 4 (1st), 3 (2nd)",
      portrayal: "Gentle with the living and blunt with the dead. Asks the question nobody wants answered in front of others.",
      goals: "Hear what the bell says once it has gone quiet."
    },
    claims: [
      { kind: "occupation", value: "Tide-priest of the Chapel of the Tides", truth: "ink" },
      { kind: "origin", value: "The Norfell coast, north of Greyhaven", truth: "ink" },
      { kind: "status", value: "Joined in Session 1", truth: "ink", story: "Session 1" }
    ]
  },
  {
    key: "garrick-hale", kind: "character", name: "Garrick Hale", maturity: "ink", pc: { player: "Tom" },
    body: "A customs officer of the Greyhaven Customs House until Session 2, when an audit found a stamp he did not forge and a signature he could not explain. He joined the party in Session 2 with his sword, his pride and a grudge against the Crown audit.\n\nHe will not talk about the audit. He does talk about the smugglers, and he owes one of them more than he admits.",
    fields: {
      role: "Disgraced customs officer", ancestry: "Human", pronouns: "he/him", ruleset: "5e",
      level: 4, ac: 15, hp: 28, speed: "30 ft", initiative: "+4",
      str: 10, dex: 18, con: 13, int: 14, wis: 12, cha: 11,
      saves: "Dex +6, Int +4", skills: "Investigation +6, Sleight of Hand +6, Perception +3, Persuasion +2", senses: "passive Perception 13", languages: "Common, Norfell cant, Court Valish",
      attacks: "**Rapier** +6, 1d8 + 4 piercing (finesse)\n**Hand crossbow** +6, 30/120 ft, 1d6 + 4 piercing",
      traits: "**Sneak Attack** 2d6 once per turn with advantage or an ally in reach\n**Paper Trail** advantage on checks to read a document for a forgery",
      resources: "Hit dice 4d8 · Action Surge not yet taken",
      portrayal: "Dry, quick and sour about his own past. Jokes until a signature is mentioned, then goes very quiet.",
      goals: "Clear his name, or find the clerk who made him the fall."
    },
    claims: [
      { kind: "occupation", value: "Adventurer; formerly customs officer", truth: "ink" },
      { kind: "status", value: "Dismissed after the Crown audit", truth: "ink", story: "Session 2" },
      { kind: "disposition", value: "Owes Nib Carrow a favour he has not repaid", truth: "pencil" }
    ]
  },
  {
    key: "liesl-coombe", kind: "character", name: "Liesl Coombe", maturity: "ink", pc: { player: "Ines" },
    body: "A scholar of drowned things who came to Greyhaven with a satchel of tide-tables, a bad cough and a case of unpublished notes. She joined the party in Session 2 after reading the same blank line in the archive that the party had been staring at.\n\nHer notes say the drowned rise only where something has been rung, and she has begun to suspect the rule runs the other way too.",
    fields: {
      role: "Scholar of drowned things", ancestry: "Human", pronouns: "she/her", ruleset: "5e",
      level: 4, ac: 12, hp: 22, speed: "30 ft", initiative: "+2",
      str: 8, dex: 14, con: 12, int: 18, wis: 13, cha: 10,
      saves: "Int +6, Wis +4", skills: "Arcana +6, History +6, Investigation +6, Medicine +4", senses: "passive Perception 11", languages: "Common, Old Norfell, Court Valish, Draconic",
      attacks: "**Ray of Frost** +6, 60 ft, 1d8 cold\n**Dagger** +4, 1d4 + 2 piercing",
      traits: "**Arcane Recovery** regain one spell slot on a short rest\n**Notes Kept Dry** she carries a waxed folio of tide-tables she will not leave behind",
      spells: "**Cantrips:** Ray of Frost, Mage Hand, Prestidigitation\n**1st (4):** Detect Magic, Shield, Identify\n**2nd (3):** Hold Person, Mirror Image",
      resources: "Hit dice 4d6 · Spell slots 4 (1st), 3 (2nd)",
      portrayal: "Brisk and delighted by anything that gets worse when it is touched. Speaks in footnotes.",
      goals: "Publish the one true account of the drowned, before the Crown can classify it."
    },
    claims: [
      { kind: "occupation", value: "Scholar of drowned things", truth: "ink" },
      { kind: "origin", value: "Valemark, by way of the university at Harrowgate", truth: "pencil" },
      { kind: "status", value: "Joined in Session 2", truth: "ink", story: "Session 2" }
    ]
  },

  // ——— The saga's named NPCs ———
  {
    key: "ysolde-marr", kind: "character", name: "Captain Ysolde Marr", maturity: "ink",
    body: "Captain of the Sable Fleet, a Crown-licensed raider with nine ships and a habit of paying for what she takes. She blockaded Greyhaven in Session 6 and made Mara Veyra an offer in Session 9.\n\nIn Session 11 she came ashore on the quay for Mara’s debt and went home with the Tide Bell. She holds it now, and she does not mean to ring it.",
    fields: {
      role: "Captain, Sable Fleet", quote: "“The sea keeps what it is owed. So do I.”", ruleset: "5e",
      level: 6, ac: 17, hp: 52, speed: "30 ft", initiative: "+3",
      str: 13, dex: 16, con: 14, int: 12, wis: 14, cha: 16,
      saves: "Dex +6, Wis +5", skills: "Intimidation +6, Persuasion +6, Perception +5", senses: "passive Perception 15", languages: "Common, Court Valish, Norfell cant",
      attacks: "**Cutlass** +6, 1d8 + 3 slashing\n**Pistol** +6, 30/90 ft, 1d10 + 3 piercing",
      traits: "**Fleet Discipline** allies within 10 ft have advantage on saves against fear\n**Paid in Full** once per session, a debt owed to her cannot be denied in her presence",
      portrayal: "Calm, amused and never in a hurry. Speaks of the sea as if it owed her money, and of the bell as if it were a debt she has collected.",
      goals: "Hold the Tide Bell for the Fleet, and make the Crown pay for every ship it has lost."
    },
    claims: [
      { kind: "occupation", value: "Captain of the Sable Fleet", truth: "ink" },
      { kind: "status", value: "Holds the Tide Bell", truth: "ink", story: "Session 11" },
      { kind: "disposition", value: "Wants the bell rung once more", truth: "pencil" }
    ]
  },
  {
    key: "brother-aldren", kind: "character", name: "Brother Aldren", maturity: "ink",
    body: "The priest of the Harbour Chapel, a soft-spoken man who lies badly and apologises often. He hid the Tide Bell in the chapel in Session 7, when the Fleet was already on the water, and believed nobody would think to look under the altar.\n\nHe lost the bell in Session 10. He will not say who he thinks rang it, only that he heard it ring once from the vestry and did not go out.",
    fields: {
      role: "Chapel priest · Harbour Chapel", ruleset: "5e",
      level: 2, ac: 12, hp: 14, speed: "30 ft", initiative: "+0",
      str: 9, dex: 10, con: 11, int: 13, wis: 16, cha: 12,
      saves: "Wis +5, Cha +3", skills: "Insight +5, Religion +3", senses: "passive Perception 13", languages: "Common, Old Norfell",
      attacks: "**Quarterstaff** +1, 1d6 - 1 bludgeoning",
      traits: "**Sanctuary Stair** the chapel’s door holds a creature for one round if he speaks its name",
      portrayal: "Sorry before he is asked. Touches the altar cloth when frightened, and always in the same place.",
      goals: "Keep the bell quiet until the sea forgives Greyhaven."
    },
    claims: [
      { kind: "occupation", value: "Chapel priest of the Harbour Chapel", truth: "ink" },
      { kind: "status", value: "Lost the Tide Bell", truth: "ink", story: "Session 10" },
      { kind: "disposition", value: "Knows more about the bell-ringer than he has said", truth: "pencil" }
    ]
  },
  {
    key: "oske", kind: "character", name: "Oske, Harbourmaster", maturity: "ink",
    body: "Harbourmaster of Greyhaven for eleven years, and the first man to see the bell was rung. He stopped speaking in Session 2 and answers questions by pointing, mostly north towards the Spire.\n\nHe fled Greyhaven in Session 7, when the Sable Fleet came up the coast. His office has been empty since, and the harbour book has no entry for the night of the bell.",
    fields: {
      role: "Harbourmaster · Greyhaven", ruleset: "5e",
      level: 3, ac: 11, hp: 18, speed: "30 ft", initiative: "+0",
      str: 10, dex: 11, con: 12, int: 12, wis: 13, cha: 10,
      saves: "Wis +3, Con +2", skills: "Perception +3, Insight +3, Survival +3", senses: "passive Perception 13", languages: "Common, Norfell cant",
      attacks: "**Boathook** +2, 1d6 piercing",
      traits: "**Knows the Water** advantage on checks to read the harbour’s channels and currents",
      portrayal: "Does not speak, and is watching you do not speak to him. Points instead, and never at the person who asked.",
      goals: "Get out of Greyhaven with his name intact, and say the thing he saw once someone asks the right question."
    },
    claims: [
      { kind: "occupation", value: "Harbourmaster of Greyhaven", truth: "ink" },
      { kind: "status", value: "Silent; fled Greyhaven", truth: "ink", story: "Session 7" },
      { kind: "disposition", value: "Knows the bell-ringer’s name", truth: "pencil" }
    ]
  },
  {
    key: "emory-dain", kind: "character", name: "Archivist Emory Dain", maturity: "ink",
    body: "Keeper of the port ledgers at the Greyhaven Archives, exact to the minute and proud of it. He has kept the ledger since before the bell and will not release a page without the correct reference.\n\nHe has written in the blank line for the night of the bell, but he will not say when or why. Session 12 will open his door only if the party knows the page number.",
    fields: {
      role: "Archivist · Greyhaven Archives", quote: "“A blank line is still a line.”", ruleset: "5e",
      level: 3, ac: 11, hp: 15, speed: "30 ft", initiative: "+0",
      str: 8, dex: 10, con: 10, int: 16, wis: 13, cha: 11,
      saves: "Int +5, Wis +3", skills: "Investigation +5, History +5", senses: "passive Perception 11", languages: "Common, Old Norfell, Court Valish",
      attacks: "**Letter-knife** +1, 1d4 - 1 piercing",
      traits: "**Rule of the Book** advantage on checks to find a reference in the Archives",
      portrayal: "Dry and exact. Loves a rule more than a person, and will bend the rule for a page number, never for a face.",
      goals: "Keep the ledger whole, whatever is written in it."
    },
    claims: [
      { kind: "occupation", value: "Archivist of the Greyhaven Archives", truth: "ink" },
      { kind: "status", value: "Keeps the port ledger", truth: "ink" },
      { kind: "disposition", value: "Wrote the blank line’s date in his own hand", truth: "pencil", story: "Session 5" }
    ]
  },
  {
    key: "lady-veyra", kind: "character", name: "Lady Veyra", maturity: "ink",
    body: "The senior of House Seradine, who holds the seal and the correspondence that goes with it. She is Mara Veyra’s patron, and she sent Mara to Greyhaven with letters that were never meant to be read.\n\nHer letters were burned at Valemark in Session 8. She has been rewriting them since, and she says nothing about who struck the match.",
    fields: {
      role: "Seradine seal · Valemark", quote: "“Every favour I have ever done is written down.”", ruleset: "5e",
      level: 7, ac: 14, hp: 48, speed: "30 ft", initiative: "+1",
      str: 9, dex: 12, con: 12, int: 16, wis: 14, cha: 18,
      saves: "Int +6, Cha +7", skills: "Persuasion +7, History +6, Insight +5", senses: "passive Perception 12", languages: "Common, Court Valish, Old Norfell",
      attacks: "**Stiletto** +3, 1d4 + 1 piercing",
      traits: "**Seal of the House** once per session, a Crown official must answer one question she asks\n**Receipts** she can name the favour behind any kindness",
      portrayal: "Speaks in favours and receipts. Warm until you are useful, then warmer. Never asks a question she does not already know the answer to.",
      goals: "Recover the burned letters before the Crown audits them, and keep Mara on a short leash."
    },
    claims: [
      { kind: "occupation", value: "Holder of the Seradine seal", truth: "ink" },
      { kind: "status", value: "Patron of Mara Veyra", truth: "ink" },
      { kind: "disposition", value: "Would give up Mara to save the House", truth: "pencil", story: "Session 8" }
    ]
  },
  {
    key: "ansel-crane", kind: "character", name: "Ansel Crane", maturity: "ink",
    body: "A dockhand on the Greyhaven quay, twenty-two and tired of being the only one who saw things. He told the party in Session 9 what he saw from a moored boat the night the bell rang at low tide, and he has told it differently since.\n\nAnsel found the party again in Session 12, before the harbour watch did. He wants to be paid, and he wants to be left out of it.",
    fields: {
      role: "Dockhand · Greyhaven quay", quote: "“We all heard it. Only one of us will say so.”", ruleset: "5e",
      level: 1, ac: 10, hp: 7, speed: "30 ft", initiative: "+0",
      str: 11, dex: 10, con: 11, int: 9, wis: 12, cha: 10,
      saves: "Str +2", skills: "Perception +3, Survival +3", senses: "passive Perception 13", languages: "Common",
      attacks: "**Gaff** +2, 1d6 piercing",
      portrayal: "Nervous, honest, and quick to say he was drunk. Looks at the water when he gets to the good part.",
      goals: "Get paid for what he saw and be off the quay before the Fleet notices him."
    },
    claims: [
      { kind: "occupation", value: "Dockhand", truth: "ink" },
      { kind: "witness", value: "Saw the bell rung at low tide, Midsummer 1542", truth: "disputed", story: "Midsummer 1542 AE" },
      { kind: "disposition", value: "Afraid of the Fleet", truth: "pencil", story: "Session 9" }
    ]
  },
  {
    key: "pell", kind: "character", name: "Pell", maturity: "ink",
    body: "Bosun of Captain Marr’s flagship, a broad man with a belaying pin he never puts down. He has served the Sable Fleet since before Session 6 and runs the crew without shouting.\n\nHe will not look at the bell when it is in the room. He hums the same four bars whenever he is lying, and he has been humming since Session 11.",
    fields: {
      role: "Bosun, Sable Fleet", quote: "“Ships don’t have owners, miss.”", ruleset: "5e",
      level: 3, ac: 13, hp: 26, speed: "30 ft", initiative: "+1",
      str: 14, dex: 12, con: 14, int: 9, wis: 11, cha: 10,
      saves: "Str +4, Con +4", skills: "Athletics +4, Perception +2", senses: "passive Perception 12", languages: "Common",
      attacks: "**Belaying pin** +4, 1d6 + 2 bludgeoning\n**Boarding axe** +4, 1d8 + 2 slashing",
      traits: "**Crew Orders** once per round, an ally within 30 ft may move without provoking opportunity attacks",
      portrayal: "Quiet and courteous, always busy with a rope. Hums when lying. Does not look at the bell.",
      goals: "Get every hand home alive, and never be asked to sign the Fleet’s book again."
    },
    claims: [
      { kind: "occupation", value: "Bosun of the Sable flagship", truth: "ink" },
      { kind: "disposition", value: "Afraid of the bell", truth: "pencil", story: "Session 11" },
      { kind: "status", value: "Serving under Captain Marr", truth: "ink" }
    ]
  },

  // ——— Greyhaven, Valemark, the Rangers, the Fleet and the Crown ———
  {
    key: "sergeant-joss-ferrow", kind: "character", name: "Sergeant Joss Ferrow", maturity: "ink",
    body: "Sergeant of the Greyhaven harbour watch, loud and tired and honest about his orders. He lowered the chain across the mole in Session 1 on the harbourmaster’s word and has not raised it since.\n\nHe would rather the chain came down, and the Crown would rather he did not say so.",
    fields: {
      role: "Sergeant · Greyhaven harbour watch", quote: "“The chain comes down when I say it does.”", ruleset: "5e",
      level: 3, ac: 15, hp: 27, speed: "30 ft", initiative: "+1",
      str: 13, dex: 12, con: 13, int: 10, wis: 12, cha: 11,
      saves: "Str +3, Con +3", skills: "Intimidation +2, Perception +3", senses: "passive Perception 13", languages: "Common",
      attacks: "**Halberd** +3, 1d10 + 1 slashing\n**Crossbow** +2, 80/320 ft, 1d8 piercing",
      portrayal: "Blunt and loud, apologetic about it afterwards. Says ‘orders’ the way other men say ‘God’.",
      goals: "Keep the harbour quiet until someone above him says otherwise."
    },
    claims: [
      { kind: "occupation", value: "Sergeant of the harbour watch", truth: "ink" },
      { kind: "status", value: "Ordered the chain shut", truth: "ink", story: "Session 1" },
      { kind: "disposition", value: "Would open the chain for the right word", truth: "pencil" }
    ]
  },
  {
    key: "tamsin-rook", kind: "character", name: "Captain Tamsin Rook", maturity: "ink",
    body: "Captain of the Norfell Rangers at the Greyhaven lodge, and the officer Kael Durin broke with in Session 4. She has not forgiven him, and she has not stopped looking for him.\n\nShe keeps Kael’s old oath-cord in a drawer at the lodge and says she wants it back. She has not said whether she means it.",
    fields: {
      role: "Captain · Norfell Rangers", quote: "“A ranger who breaks faith is still a ranger in the dark.”", ruleset: "5e",
      level: 5, ac: 16, hp: 44, speed: "30 ft", initiative: "+3",
      str: 12, dex: 16, con: 13, int: 11, wis: 15, cha: 12,
      saves: "Str +4, Dex +5", skills: "Survival +6, Perception +6, Stealth +5", senses: "passive Perception 16", languages: "Common, Norfell cant",
      attacks: "**Longsword** +5, 1d8 + 3 slashing\n**Longbow** +5, 150/600 ft, 1d8 + 3 piercing",
      traits: "**Hunter’s Mark** once per turn, +1d6 damage to a creature she has marked",
      portrayal: "Flat voice, hand near the sword. Respects competence above obedience and forgives nothing.",
      goals: "Bring Kael back to the lodge, alive or on a charge."
    },
    claims: [
      { kind: "occupation", value: "Captain of the Norfell Rangers", truth: "ink" },
      { kind: "status", value: "Broken with Kael Durin", truth: "ink", story: "Session 4" },
      { kind: "disposition", value: "Wants Kael’s oath-cord back", truth: "pencil" }
    ]
  },
  {
    key: "hollis-wren", kind: "character", name: "Hollis Wren", maturity: "ink",
    body: "A Crown auditor from the office at Valemark, polite, precise and dull on purpose. He reads the books the way other men read faces, and he has been working through the Greyhaven customs accounts since Session 5.\n\nHe is the reason Garrick Hale was dismissed. He is not finished with the Crown’s debts, nor with the Crown’s sea.",
    fields: {
      role: "Crown auditor · Valemark", quote: "“Every debt has a clerk. Find the clerk.”", ruleset: "5e",
      level: 4, ac: 12, hp: 22, speed: "30 ft", initiative: "+0",
      str: 8, dex: 11, con: 10, int: 16, wis: 13, cha: 12,
      saves: "Int +5, Wis +3", skills: "Investigation +5, Insight +3, Persuasion +3", senses: "passive Perception 13", languages: "Common, Court Valish",
      attacks: "**Penknife** +1, 1d4 - 1 piercing",
      traits: "**Writ of Audit** once per session, compel a Crown office to produce its books",
      portrayal: "Polite, mild, and unshakeably certain that the mistake is somewhere in the paperwork. Notices the one signature that is wrong.",
      goals: "Find what the Crown owes the sea, and who has been paying it."
    },
    claims: [
      { kind: "occupation", value: "Crown auditor", truth: "ink" },
      { kind: "status", value: "Working through the Greyhaven customs accounts", truth: "ink", story: "Session 5" },
      { kind: "disposition", value: "Wants Garrick Hale’s testimony", truth: "pencil" }
    ]
  },
  {
    key: "nib-carrow", kind: "character", name: "Nib Carrow", maturity: "ink",
    body: "A smuggler on the Greyhaven strand, quick, friendly and always counting. Garrick Hale owes him more than he admits, and Nib has never once mentioned it at the table.\n\nHe runs the Salt Ring’s lighters from the caves north of the mole, and he has kept the Ring’s lamps lit through the blockade.",
    fields: {
      role: "Smuggler · Greyhaven strand", ruleset: "5e",
      level: 2, ac: 13, hp: 16, speed: "30 ft", initiative: "+3",
      str: 10, dex: 16, con: 11, int: 12, wis: 10, cha: 13,
      saves: "Dex +5", skills: "Sleight of Hand +5, Stealth +5, Deception +3", senses: "passive Perception 10", languages: "Common, Norfell cant",
      attacks: "**Shortsword** +5, 1d6 + 3 piercing\n**Throwing knife** +5, 20/60 ft, 1d4 + 3 piercing",
      traits: "**Cunning Action** dash, disengage or hide as a bonus action",
      portrayal: "Friendly, quick and forever pricing things. Pays his debts in gossip before he pays them in coin.",
      goals: "Keep the Salt Ring’s lamps lit and the Guild off his back."
    },
    claims: [
      { kind: "occupation", value: "Smuggler", truth: "ink" },
      { kind: "disposition", value: "Runs the Salt Ring’s lighters", truth: "pencil" },
      { kind: "disposition", value: "Holds Garrick Hale’s IOU", truth: "ink" }
    ]
  },
  {
    key: "maud-tallow", kind: "character", name: "Maud Tallow", maturity: "ink",
    body: "Innkeeper of the Drowned Lantern on the Greyhaven strand. She is warm, nosy and keeps a second ledger of her own in the cellar, of who drank what on which night.\n\nShe has kept the Lantern open through the blockade, and she has heard more about the bell in her common room than the Rangers have.",
    fields: {
      role: "Innkeeper · the Drowned Lantern", quote: "“Sit by the fire. The sea will keep till morning.”", ruleset: "5e",
      level: 1, ac: 10, hp: 9, speed: "30 ft", initiative: "+0",
      str: 10, dex: 10, con: 12, int: 12, wis: 14, cha: 15,
      saves: "Wis +4, Cha +4", skills: "Insight +4, Persuasion +4", senses: "passive Perception 12", languages: "Common",
      attacks: "**Club** +2, 1d4 bludgeoning",
      traits: "**Hears Everything** advantage on checks to overhear the common room",
      portrayal: "Warm, nosy and quick with a bottle. Trades rooms for songs and keeps score for both.",
      goals: "Keep the Lantern open through the blockade and the Fleet out of the cellar."
    },
    claims: [
      { kind: "occupation", value: "Innkeeper", truth: "ink" },
      { kind: "status", value: "Kept the Lantern open through the blockade", truth: "ink", story: "Session 6" },
      { kind: "disposition", value: "Knows which boat carried the lamps", truth: "pencil" }
    ]
  },
  {
    key: "master-gunner-brann", kind: "character", name: "Master-Gunner Brann", maturity: "ink",
    body: "Master-gunner of the Sable Fleet, cheerful about explosions and quiet about everything else. He counts barrels aloud when nervous and has counted them every night since the blockade of Greyhaven.\n\nHe thinks Captain Marr is too kind to Mara Veyra. He has not said so to her face.",
    fields: {
      role: "Master-gunner · Sable Fleet", ruleset: "5e",
      level: 3, ac: 14, hp: 33, speed: "30 ft", initiative: "+1",
      str: 14, dex: 12, con: 14, int: 9, wis: 10, cha: 8,
      saves: "Str +4, Con +4", skills: "Athletics +4, Perception +2", senses: "passive Perception 12", languages: "Common",
      attacks: "**Boarding axe** +4, 1d8 + 2 slashing\n**Swivel gun** +3, 60/240 ft, 2d6 piercing",
      traits: "**Powder Keeps** the Fleet’s guns fire on a wet deck without misfire",
      portrayal: "Jolly about bangs and gunpowder, grim about everything else. Talks to his guns.",
      goals: "Keep the powder dry and the Fleet paid."
    },
    claims: [
      { kind: "occupation", value: "Master-gunner of the Sable Fleet", truth: "ink" },
      { kind: "disposition", value: "Thinks Marr is too kind to Mara", truth: "pencil", story: "Session 9" }
    ]
  },
  {
    key: "anit-saltry", kind: "character", name: "Anit Saltry", maturity: "ink",
    body: "A net-mender on the North Strand, plain-spoken and long-remembering. Her son’s name is on the Fleet muster, though he has not been seen on any ship since Session 6.\n\nShe was on the water the night the bell rang and says so to anyone who asks. Almost nobody asks.",
    fields: {
      role: "Net-mender · North Strand", quote: "“We all heard it. Only one of us says so.”", ruleset: "5e",
      level: 1, ac: 10, hp: 8, speed: "30 ft", initiative: "+0",
      str: 9, dex: 11, con: 10, int: 11, wis: 13, cha: 12,
      saves: "Wis +3", skills: "Perception +3, Insight +3", senses: "passive Perception 13", languages: "Common",
      attacks: "**Net knife** +1, 1d4 - 1 slashing",
      traits: "**Long Memory** advantage on checks to recall who was on a boat and when",
      portrayal: "Plain talk, long silences, a hand always busy with twine. Knows who was lying on the water and says so.",
      goals: "Get her son’s name off the Fleet muster."
    },
    claims: [
      { kind: "occupation", value: "Net-mender", truth: "ink" },
      { kind: "disposition", value: "Saw Ansel Crane’s boat that night", truth: "pencil", story: "Midsummer 1542 AE" },
      { kind: "status", value: "Her son is on the Fleet muster", truth: "ink" }
    ]
  },
  {
    key: "doran-pike", kind: "character", name: "Doran Pike", maturity: "ink",
    body: "A clerk of the Greyhaven Customs House, prim and nervous, who keeps a second copy of everything he writes. He has copied the seal-book at least twice this year, once for the Crown and once for himself.\n\nHe knows Garrick Hale from the old days. He has not told Garrick that the stamp Hale was dismissed for is on his own copy.",
    fields: {
      role: "Clerk · Greyhaven Customs House", quote: "“I have a second copy. I always have a second copy.”", ruleset: "5e",
      level: 1, ac: 11, hp: 7, speed: "30 ft", initiative: "+0",
      str: 8, dex: 11, con: 9, int: 14, wis: 11, cha: 10,
      saves: "Int +4", skills: "Investigation +4, Sleight of Hand +2", senses: "passive Perception 10", languages: "Common, Old Norfell",
      attacks: "**Quill knife** +1, 1d4 - 1 piercing",
      traits: "**Clerk’s Hand** can copy a signature from a sample in a minute, well enough to pass a glance",
      portrayal: "Prim and jumpy. Hides everything in duplicate, including his own nerves.",
      goals: "Keep his post, and keep his copies safe from the Crown."
    },
    claims: [
      { kind: "occupation", value: "Clerk of the customs house", truth: "ink" },
      { kind: "disposition", value: "Holds the second seal-book copy", truth: "pencil" }
    ]
  },
  {
    key: "edda-holm", kind: "character", name: "Edda Holm", maturity: "ink",
    body: "A scout of the Norfell Rangers, quiet and certain. She is fond of Kael Durin and certain he is wrong, and she will tell you the weather before you ask.\n\nShe can follow a boat’s wake by moonlight. She has been following Kael’s since Session 4, and she has not reported all of it to Tamsin Rook.",
    fields: {
      role: "Scout · Norfell Rangers", quote: "“He still knows the tides better than the Captain does.”", ruleset: "5e",
      level: 3, ac: 14, hp: 24, speed: "30 ft", initiative: "+3",
      str: 11, dex: 16, con: 12, int: 10, wis: 14, cha: 9,
      saves: "Str +2, Dex +5", skills: "Stealth +5, Survival +4, Perception +4", senses: "passive Perception 14", languages: "Common, Norfell cant",
      attacks: "**Shortbow** +5, 80/320 ft, 1d6 + 3 piercing\n**Dagger** +5, 1d4 + 3 piercing",
      traits: "**Ranger’s Eye** can track a boat by its wake in moonlight",
      portrayal: "Quiet, fond, and slightly amused by everyone. Gives the weather as a verdict.",
      goals: "Bring Kael home before Tamsin does something permanent."
    },
    claims: [
      { kind: "occupation", value: "Scout of the Norfell Rangers", truth: "ink" },
      { kind: "disposition", value: "Loyal to Kael, not to the oath", truth: "pencil", story: "Session 4" }
    ]
  },
  {
    key: "hob-ferris", kind: "character", name: "Hob Ferris", maturity: "ink",
    body: "A ferryman who rows the Greyhaven boats out to the Spire when the tide allows. He talks while he rows and stops when the water changes, which is how the party learned the water changes.\n\nHe charges silver and one question. Session 12 will ask him for the sea-door key, and he will want to know why.",
    fields: {
      role: "Ferryman · the Spire boats", quote: "“The Spire doesn’t mind who comes. It minds who stays.”", ruleset: "5e",
      level: 2, ac: 12, hp: 18, speed: "30 ft", initiative: "+1",
      str: 13, dex: 12, con: 13, int: 9, wis: 12, cha: 11,
      saves: "Str +3, Con +3", skills: "Athletics +3, Perception +3, Survival +3", senses: "passive Perception 13", languages: "Common",
      attacks: "**Oar** +3, 1d6 + 1 bludgeoning",
      traits: "**Slack Water** knows the hour the tide turns, to within a quarter of an hour",
      portrayal: "Chatty until the water changes, then silent and listening. Charges silver, and always asks the question first.",
      goals: "Keep the sea door open for whoever pays, and stay alive afterwards."
    },
    claims: [
      { kind: "occupation", value: "Ferryman", truth: "ink" },
      { kind: "status", value: "Holds the sea-door key", truth: "pencil" }
    ]
  },

  // ——— Creatures of the sea and the Spire ———
  {
    key: "drowned-sailor", kind: "character", name: "Drowned Sailor", maturity: "ink",
    body: "A dockhand or a deckhand the sea took in winter and gave back in the wrong order. They come out of the surf at low tide and walk towards the lamps, slowly and without apology.\n\nThey are the first thing the party meets on the strand and the last thing the Fleet expects to see.",
    fields: {
      role: "Undead · Greyhaven strand", category: "Adversary", ruleset: "5e",
      cr: "1/4", ac: 10, hp: 11, speed: "30 ft, swim 20 ft", initiative: "+0",
      str: 12, dex: 9, con: 12, int: 5, wis: 8, cha: 4,
      senses: "darkvision 60 ft", languages: "understands what it knew in life", resistances: "immune poisoned",
      traits: "**Undead Fortitude** on reaching 0 HP, DC 5 Con save to drop to 1 HP instead",
      actions: "**Boathook** +3, 1d6 + 1 piercing\n**Drag** grapple, pulls its target 5 ft toward the water"
    },
    claims: [{ kind: "location", value: "The Greyhaven strand at low tide", truth: "ink" }]
  },
  {
    key: "gull-swarm", kind: "character", name: "Gull Swarm", maturity: "ink",
    body: "Gulls over the quay, always more of them than were there a moment ago. They gather where someone is lying and scream when the lie is close enough to hear.\n\nThey are not a plot. They are a warning the table can read if it likes, and nobody has asked them anything yet.",
    fields: {
      role: "Beast · Swarm over the quay", category: "Adversary", ruleset: "5e",
      cr: "1/2", ac: 12, hp: 22, speed: "10 ft, fly 40 ft", initiative: "+2",
      str: 6, dex: 15, con: 10, int: 2, wis: 12, cha: 5,
      senses: "passive Perception 13", resistances: "resists bludgeoning, piercing and slashing damage",
      traits: "**Swarm** occupies another creature’s space\n**Scream** when someone within 30 ft lies aloud, the swarm rises and the lie is heard by everyone on the quay",
      actions: "**Beaks and Wings** +4, 2d4 piercing; a creature in the swarm’s space must succeed on DC 12 Con or be blinded until the end of its next turn"
    },
    claims: [{ kind: "location", value: "The Quay, Greyhaven", truth: "ink" }]
  },
  {
    key: "fleet-marine", kind: "character", name: "Fleet Marine", maturity: "ink",
    body: "A marine of the Sable Fleet, wearing a sea-glass pin for every boarding he has made. Disciplined and bored until ordered otherwise, and deadly once he is.\n\nThe Fleet keeps a marine on every flagship to hold the gangway, and a second on the quay when the Fleet is ashore.",
    fields: {
      role: "Marine · Sable Fleet", category: "Adversary", ruleset: "5e",
      cr: 1, ac: 16, hp: 30, speed: "30 ft", initiative: "+1",
      str: 13, dex: 12, con: 13, int: 9, wis: 11, cha: 9,
      skills: "Athletics +3, Perception +2", senses: "passive Perception 12", languages: "Common",
      traits: "**Pack Tactics** advantage on attacks against a creature within 5 ft of one of its allies",
      actions: "**Glaive** +3, 1d10 + 1 slashing\n**Shortbow** +3, 80/320 ft, 1d6 + 1 piercing",
      reactions: "**Parry** +2 AC against one melee attack that would hit it"
    },
    claims: [{ kind: "location", value: "Sable Anchorage, inside the mole", truth: "ink" }]
  },
  {
    key: "salt-wight", kind: "character", name: "Salt Wight", maturity: "pencil",
    body: "What the sea makes of a person who drowned twice. It stands in the wet on the Spire stair and does not drip, and where it has stood the stone is white with dried brine.\n\nThe Spire’s old keepers left a salt cross on the stair. The wights walk around it, and the party has not yet worked out why.",
    fields: {
      role: "Undead · Spire stair", category: "Adversary", ruleset: "5e",
      cr: 2, ac: 13, hp: 36, speed: "30 ft, climb 30 ft", initiative: "+2",
      str: 14, dex: 14, con: 13, int: 6, wis: 10, cha: 6,
      senses: "darkvision 60 ft", resistances: "resists cold and fire; immune poisoned",
      traits: "**Brine Grip** a creature it has grappled takes 1d4 necrotic damage at the start of its turn",
      actions: "**Claw** +4, 1d6 + 2 slashing and 1d4 necrotic\n**Salt Spray** (recharge 5–6) 10-ft cone, DC 12 Con or 2d6 necrotic and blinded until the end of its next turn"
    },
    claims: [{ kind: "location", value: "The Spire stair, wet stone", truth: "pencil" }]
  },
  {
    key: "tide-wraith", kind: "character", name: "Tide Wraith", maturity: "pencil",
    body: "The tide keeps its own count, and when the count is wrong it sends a wraith up the line to correct it. Ships lost twice in one winter drew one of these in towards the Spire.\n\nIt speaks in the cadence of the bell. Nobody has yet heard it speak in a voice of its own.",
    fields: {
      role: "Spirit · the tide line", category: "Adversary", ruleset: "5e",
      cr: 3, ac: 13, hp: 45, speed: "fly 40 ft (hover)", initiative: "+3",
      str: 6, dex: 16, con: 14, int: 10, wis: 14, cha: 12,
      senses: "darkvision 60 ft", languages: "understands Common and Old Norfell",
      resistances: "resists acid, cold, fire, lightning and thunder; immune necrotic and poisoned",
      traits: "**Incorporeal Movement** passes through creatures and objects, though not through salt",
      actions: "**Chill Touch** +5, 2d8 necrotic; DC 12 Con or the target’s maximum HP is reduced until it finishes a long rest",
      reactions: "**Drown Call** when a creature within 30 ft speaks a name aloud, DC 13 Wis or it moves towards the water"
    },
    claims: [{ kind: "location", value: "The tide line below the Spire", truth: "pencil" }]
  },
  {
    key: "unnamed-singer", kind: "character", name: "The Unnamed Singer", maturity: "pencil",
    body: "What Sings Below is still only a rumour: a note under the Spire stair that people hum without knowing they are doing it. This entry records what the note might be, and nothing in it is yet decided.\n\nIt is dormant. The GM means to keep it so until the saga calls for it, and no one who has heard it clearly has come back to describe it.",
    fields: {
      role: "Dormant · beneath the Spire", category: "Adversary", ruleset: "5e",
      cr: 5, ac: 16, hp: 78, speed: "10 ft, swim 40 ft", initiative: "+0",
      str: 18, dex: 8, con: 16, int: 12, wis: 14, cha: 16,
      senses: "blindsight 60 ft", languages: "none heard",
      traits: "**Unknown** no one who heard it has returned to describe it",
      actions: "**Song** (recharge 6) creatures within 60 ft must succeed on DC 14 Wis or be charmed until the end of their next turn\n**Tidal Crush** +7, 3d8 + 4 bludgeoning"
    },
    claims: [{ kind: "location", value: "Beneath the Spire stair", truth: "pencil" }]
  }
];
