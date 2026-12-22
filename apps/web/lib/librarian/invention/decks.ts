/**
 * What Relic deals when the GM leaves something open.
 *
 * Models all lean the same way when left to choose, so the choosing is done by
 * chance from here and the model does the writing. Each card is a situation
 * rather than an image: it says how something works, and leaves what it looks
 * like to whoever writes it. The GM's own words always come before a card.
 */
export const LIVING=[
  "in towns that move with the grazing twice a year","in rooms cut into a quarry that is still being worked","on terraces, each owned by the family above it",
  "in one enormous building nobody ever finished","along a road so long that villages are named by their distance","in orchards planted around and through their houses",
  "beside machines they maintain but did not build","forty to a roof, in rented halls with strict rules","in towns built around one shared oven",
  "underground in summer and above ground in winter","on scattered farms, meeting only on fixed market days","on a high plateau with one way up and a queue for it",
  "in a city whose districts belong to trades","in towns laid out to a plan nobody can read any more","in walled inns a day apart, with nothing between them",
  "in glasshouses against the cold","on ground won from a battlefield, still turning things up","inside the shell of a larger, older city",
  "in big households joined by work rather than blood","on a steep hill where everything trades downhill","in a port where cranes lift the ships out every night",
  "in stilted streets above their own fields","in wagons that never unhitch","around a university that owns the ground they stand on",
  "in a valley where every wall is somebody’s border","in old barracks, by regiment, long after the war"
] as const;
export const SCARCE=[
  "firewood","doctors","soap","shade","honest measures","seed grain","sleep","spare parts","children","privacy","iron","letters from outside","good boots","coin small enough to spend",
  "midwives","land nobody owns","dye","cooking fat","days off","trust in strangers","accurate maps","draught animals","witnesses willing to speak","glass","teachers","needles","rope that holds","silence"
] as const;
export const POWER=[
  "whoever cooks for the garrison","retired soldiers paid in land","a school that grants every licence","the family who own the wells","a court that sits once a year","an elected post nobody wants",
  "a company that was only meant to visit","the people who keep the roads open","an occupying army that is very polite","a priesthood that argues in public","three mayors with equal claims","a ruler aged nine, and two tutors",
  "whoever wins the yearly lottery","a union of porters","an absent landlord’s agent","the herders, since only they can move the animals","a council of foreigners, chosen for being foreign","a machine’s timetable",
  "the heads of four rival kitchens","travelling judges","the winners of a war the losers never noticed","a theatre company that won the town in a bet","the only healers for a month’s walk","a peace treaty with nobody left to enforce it","the oldest pupil in each street","a committee that meets in secret and publishes its minutes"
] as const;
export const PROBLEM=[
  "something priceless has come up for sale","two people have a true claim to the same thing","the one person everyone relies on has stopped","a stranger is buying everything, at a fair price","a new law comes into force in days",
  "a false rumour has turned out to be useful","the wrong person was punished, and is coming home","a great work was abandoned half done","something works that should not","someone has walked off with the only key","the border has moved overnight",
  "a celebration cannot be called off","the cure costs somebody else something","people who went missing are back, and happier","both sides are rigging the same contest","an inheritance comes with a condition","everyone has downed tools at once",
  "somebody is causing the shortage","a mistake nobody will admit to is getting bigger","an interpreter has been softening every insult","an honoured guest will not leave","an enemy wants to surrender, and nobody will accept it","a success nobody can repeat",
  "animals have arrived out of season, and stay","a promise made by the dead has fallen due","the best liar in the region has started telling the truth","a prisoner nobody remembers arresting","someone has been doing another person’s job for years"
] as const;
export const WONDER=[
  "comes from keeping still for a whole day","is cooked and eaten","gathers in things that have been mended many times","follows certain plants, and their true names","is weather, and can be herded",
  "is borrowed from years not yet lived","belongs to animals, who hire it out","comes from errors in how something was built","is danced, and takes more than one person","comes from wearing what another person wore",
  "is counting, done long enough","does not exist, and everyone pretends it does","is in metals that remember their shape","rises from particular fields","favours the left-handed","is a colour some people cannot see",
  "belongs to old machines that are treated as saints","is owed to guests","passes on when a skill is taught","is tied in knots","is what a place feels about the people in it","leaks out of finished arguments","is dull, regulated and taxed","only works for the unlucky"
] as const;
export const MOOD=[
  "dry comedy","tense and polite","busy, warm, and slightly off","grand and a little shabby","hungry and hopeful","sunlit and wrong","tired and kind","loud and competitive","bureaucratic menace","homesick","festive, with knives out",
  "patient and circling","awed","scrappy and inventive","full of gossip","exhilarated","generous but suspicious","courtly farce","practical, in the face of the impossible","tender","feverish","proud and failing"
] as const;

export const WANTS=[
  "to be asked to stay","to hand a duty over before anyone notices they failed at it","to win an argument with someone who has died","to be paid what they were promised","to keep two friends from meeting","to be punished by the right person",
  "to buy back something they sold too cheaply","to finish before a rival does","to be ordinary again","to get a child out of the family trade","to be believed about something small","to retire with their name intact","to find out who recommended them",
  "to stop a wedding without being seen to","to be owed instead of owing","to prove a teacher wrong","to go home, and be missed when they leave","to keep a job they do badly","to give away something nobody will accept","to be forgiven without explaining",
  "to learn a trade they are too old for","to keep a truce they never agreed with","to be first to know","to make somebody laugh again","to have their work signed","to repay a kindness that ruined them"
] as const;
export const HABITS=[
  "answers the question before last","mends things while talking, badly","keeps exact accounts of favours","never sits with others standing","laughs just before bad news","gives everybody a job","eats constantly and shares none of it",
  "repeats the last word said to them","tells the truth, but late","dresses for a grander occasion","asks what everything cost","is always just leaving","apologises to objects","quotes a relative nobody has met","writes down what they are told and reads it back wrong",
  "bargains over things that are free","stands too close","remembers names and forgets faces","carries far too much","hates being thanked","changes the subject to food","speaks for a silent companion","corrects other people’s stories","counts the exits aloud"
] as const;
export const FINDS=[
  "a door used so rarely that furniture stands against it","a price list with one line scratched out","a meal laid for one more than live here","a repair better than the thing it repairs","a rule on the wall that everybody breaks","somebody else’s initials on everything",
  "a tool made for a left hand","a window that has been bricked up from outside","an animal that is clearly in charge","a stair with a step nobody uses","a child’s drawing that is accurate","a queue with nothing at the front","a floor worn down in the wrong place",
  "two locks, one of them new","a gift still wrapped","a map that leaves this place out","a chair kept for someone","marks on a doorframe that go too high","a collection with a gap in it","a warm room with no fire","a boot print halfway up a wall","a garden growing something illegal",
  "a portrait turned to the wall and still dusted","a bed that has never been slept in","a game left half played","something heavy, moved recently","a smell of paint","instructions for an emergency that already happened"
] as const;
