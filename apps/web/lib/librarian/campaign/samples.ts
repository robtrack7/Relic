/** A finished answer to each step of making a campaign, as a model would give it. */
export const IDEAS=[
  ["The Unpaid Road","The road company stopped paying its menders two winters ago and hides it."],["Nine Weddings","Every marriage contract in the valley names the same witness, who cannot be found."],
  ["The Borrowed Court","The judge is an actor whose troupe cannot leave until the last case closes."],["Seed Debt","The grain store lends seed that belongs to a neighbouring town."],
  ["Quarry Rules","Two crews dig toward each other under the same hill."],["The Late Census","The count was finished early, and somebody was paid to add a street."]
].map(([title,truth])=>({title,truth,wants:"The menders want wages; the company wants quiet.",play:"Ask, follow, bargain and choose whom to back.",odds:.1}));

export const WORLD={
  voice:{manner:"Tradespeople who say half of what they mean, told drily.",words:["haul (a job of work)"],avoid:["courtly speech"]},
  title:"The Unpaid Road",premise:"The road through Orrin Pass is closing, and nobody will say why. You have a load to deliver before the snow.",
  truth:"The road company spent its repair money on a lawsuit it lost. Its steward hides the ledgers while the menders let the bridges go, one at a time. Each side believes the other started it, and winter will settle it for both of them.",
  history:[{title:"The Long Lawsuit",when:"Six years ago",what:"The company sued the upper towns over tolls and lost everything it had saved.",left:"The judgement is still nailed up, with the sum cut out.",at:"Toll House"}],
  powers:[
    {name:"The Menders",kind:"faction",who:"Forty labourers who keep the bridges.",want:"Two years of wages.",method:"They stop work where it hurts most, and never put lives at risk.",moves:["They close the east bridge.","They hold the winter stores.","They take the toll house and run the road themselves."],place:"East Bridge"}
  ],
  places:[{name:"Toll House",what:"Where every cart stops and pays."},{name:"East Bridge",what:"Half its planks are stacked neatly beside it."},{name:"Upper Yard",what:"Stores, sleds and a locked office."}],
  people:[
    {name:"Osk Tamrel",who:"The steward, who counts out loud.",want:"To get through the winter unfound.",place:"Upper Yard",tie:{to:"Tibbet Harrun",how:"owes a debt to"}},
    {name:"Tibbet Harrun",who:"Forewoman of the menders.",want:"The ledgers, in her hands.",place:"East Bridge",side:"The Menders",tie:{to:"Osk Tamrel",how:"knows"}},
    {name:"Pell Dunnic",who:"Keeps the gate and sells what he hears.",want:"A place on the winning side.",place:"Toll House",tie:{to:"Osk Tamrel",how:"knows"}}
  ]
};
export const WAY={
  secrets:[{name:"Where the money went",truth:"The lawsuit took it all.",clues:[{clue:"A receipt from a court three towns away",at:"Upper Yard"},{clue:"The missing sum matches the arrears",at:"Toll House"},{clue:"She was told a different figure",at:"Tibbet Harrun"}]}],
  chapters:[{title:"Before the Snow",question:"Who keeps the road open?",change:"Someone new holds the toll.",ways:["Back the menders and open the stores","Get the steward out before he is found"]}],
  scenes:[
    {title:"Stopped at the Gate",place:"Toll House",cast:["Pell Dunnic"],happens:"The gate is down and carts are backing up behind you.",beats:["A driver tries to push through.","Pell offers a price."],after:[]},
    {title:"The Stacked Planks",place:"East Bridge",cast:["Tibbet Harrun"],happens:"The menders will lay the planks for a promise.",beats:["Tibbet names her terms.","The river rises."],after:["Stopped at the Gate"],only:"they go to the bridge"},
    {title:"The Locked Office",place:"Upper Yard",cast:["Osk Tamrel"],happens:"The steward is burning paper.",beats:["He asks for help.","A page survives."],after:["Stopped at the Gate"],only:"they go up to the yard"},
    {title:"The Last Cart",place:"Toll House",cast:["Osk Tamrel","Tibbet Harrun"],happens:"Everyone arrives at the gate with the first snow.",beats:["Both sides ask who you believe."],after:["The Stacked Planks","The Locked Office"],ending:true}
  ]
};
/** What follows, once the steward has got away. */
export const NEXT={
  chapter:{title:"What the Road Owes",question:"Who pays the menders now that the steward is gone?",change:"The road answers to somebody new.",ways:["Bring the steward back","Open the stores without him"]},
  keep:[{title:"The Locked Office",now:"The steward’s clerk still has the key.",fits:"yes"}],
  places:[{name:"Drovers Rest",what:"A long stable where carts wait out the snow."}],
  people:[{name:"Ilka Varn",who:"A carter who saw which way he went.",want:"Her load delivered.",place:"Drovers Rest",tie:{to:"Pell Dunnic",how:"knows"}}],
  clues:[{secret:"Where the money went",clue:"Ilka was paid in the court town’s coin",at:"Ilka Varn"}],
  scenes:[
    {title:"Snow at the Stable",place:"Drovers Rest",cast:["Ilka Varn"],happens:"Forty carters are out of hay, and they all ask you what now.",beats:["A horse goes down.","Ilka offers a trade."],after:[]},
    {title:"The Stores Stand Open",place:"Upper Yard",cast:["Tibbet Harrun"],happens:"The menders are handing out grain that isn’t theirs.",beats:["Someone takes too much."],after:["Snow at the Stable"],only:"they go to the yard"},
    {title:"Tracks Over the Pass",place:"East Bridge",cast:["Osk Tamrel"],happens:"The steward is stuck on the far side with the strongbox.",beats:["The planks shift."],after:["Snow at the Stable"],only:"they follow him"}
  ]
};
