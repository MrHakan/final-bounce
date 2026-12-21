export const RELATIONS = {
  'red-blue': "rivals: Blue's calm drives Red mad; Blue needles Red with two words.",
  'yellow-teal': 'odd duo: Teal calms Yellow with terrifying odds, and is secretly protective.',
  'pink-ivory': 'crush: Pink adores Ivory and swoons; Ivory is courteous and flustered.',
  'orange-green': "streamer & fan: Orange wants content, Green just vibes as Orange's one loyal viewer.",
  'red-orange': 'spotlight rivals: both fight loudly for attention and camera time.',
  'blue-green': 'chill buddies: quiet friends who barely need words.',
  'yellow-red': "fear: Yellow is terrified of Red's rage.",
  'teal-orange': "fact-check: Teal keeps correcting Orange's inflated numbers.",
  'pink-everyone': 'main character: Pink thinks every death is secretly about her.',
  'ivory-everyone': 'old-school etiquette: Ivory calls everyone Master or Miss.',
};

export const LINES = {
  red: {
    danger: [
      'THIS GAME IS RIGGED!',
      'WHO MOVED THAT WALL?!',
      'GRAVITY IS CHEATING!',
      'FIX YOUR PHYSICS!',
      'I DEMAND A REMATCH!',
      "BAD BOUNCE! DOESN'T COUNT!",
      'LAG! THAT WAS LAG!',
      'CALL THE REF! FOUL!',
      'I HATE PURPLE SO MUCH!',
      'MY CORNERS SLIPPED!',
      'UNINSTALL THIS TOWER!',
      'NOT MY FAULT! NEVER IS!',
      'THE FLOOR BETRAYED ME!',
      "I WASN'T EVEN TRYING!",
      'STOP RISING, YOU PUDDLE!',
      'TERRIBLE LEVEL DESIGN!',
      "I'LL SUE THE DEVS!",
      'THIS TOWER IS GARBAGE!',
    ],
    blade: [
      '{killer}, YOU CHEATER!',
      'BAN {killer} RIGHT NOW!',
      'COWARD MOVE, {killer}!',
      'PUT THAT DOWN, {killer}!',
      'NO FAIR, {killer}! REMATCH!',
      '{killer} GOT LUCKY!',
      "THAT'S ILLEGAL, {killer}!",
      'CHEAP SHOT, {killer}!',
      'FIGHT ME FAIR, {killer}!',
      'WHO GAVE {killer} A BLADE?!',
      'FIGHT WITHOUT TOYS, {killer}!',
      'HANDS OFF MY CORNERS!',
      'YOU MISSED! OH WAIT—',
    ],
    taunt: [
      'SIT DOWN, {victim}!',
      'OUTTA MY WAY, {victim}!',
      'GET SLICED, {victim}!',
      'TOO SLOW, {victim}!',
      'MY TOWER NOW, {victim}!',
      'LEARN TO BOUNCE, {victim}!',
      'BOOM! BYE, {victim}!',
      'SKILL ISSUE, {victim}!',
      'NEVER STOOD A CHANCE!',
      'EAT BLADE, {victim}!',
      'BOW TO THE CHAMP, {victim}!',
      'TRY HARDER, {victim}!',
      'NEXT! WHO ELSE?!',
    ],
    react: [
      'HAHA! LATER, {victim}!',
      'WATCH ME WIN, {victim}!',
      'ONE LESS LOSER!',
      "CAN'T RELATE, {victim}!",
      'MOVE FASTER, {victim}!',
      'SQUISHED! HA! {victim}!',
      "SHOULD'VE BOUNCED HIGHER!",
      "THAT'S EMBARRASSING!",
      "DON'T BLAME ME, {victim}!",
      'FREE SPOT! THANKS!',
      'TOUGH LUCK, {victim}!',
      'BYE BYE, {victim}!',
      'LOOK WHO FELL! HA!',
    ],
    close: [
      'I WAS RIGHT THERE!!',
      'ONE MORE BOUNCE!!',
      'NO! I ALREADY WON!',
      'ROBBERY! PURE ROBBERY!',
      'COUNT IT! I TOUCHED IT!',
      "SO CLOSE! I'M FURIOUS!",
      'FIRST PLACE WAS MINE!',
      'WHO MOVED THE FINISH?!',
      'THIS IS A SCAM!',
    ],
  },

  blue: {
    danger: [
      'yeah. tracks.',
      'cool. fine.',
      'called it.',
      'fair enough.',
      'whatever.',
      'welp.',
      'classic.',
      'oh. purple.',
      'needed a nap anyway.',
      'gravity wins.',
      'seen worse.',
      "guess i'm done.",
      'not ideal.',
      "floor's wet.",
      'slow day.',
      'meh.',
      'figures.',
      'alright then.',
    ],
    blade: [
      'nice one, {killer}.',
      'clean cut, {killer}.',
      'rude.',
      'oh. sharp.',
      'bold move, {killer}.',
      'fair play, {killer}.',
      'two halves now.',
      "didn't see that.",
      'ouch. kinda.',
      'ok, {killer}.',
      'respect, {killer}.',
      'needed a trim.',
      'smooth, {killer}.',
    ],
    taunt: [
      'oops.',
      'my bad, {victim}.',
      'excuse me.',
      'later, {victim}.',
      'just passing by.',
      'nothing personal.',
      'sliced.',
      'night, {victim}.',
      'neat.',
      'off you go.',
      'took your spot.',
      'easy.',
      'bye, {victim}.',
    ],
    react: [
      'yikes.',
      'rough, {victim}.',
      'oof.',
      'rip, {victim}.',
      'unlucky.',
      'tough.',
      'there goes {victim}.',
      'bummer.',
      'happens.',
      'wild.',
      'bye then.',
      'not great, {victim}.',
      'see ya.',
    ],
    close: [
      'almost.',
      'almost cared.',
      'peak comedy.',
      'inches away. cool.',
      "eh. second's fine.",
      'nearly had it.',
      'story of my life.',
      'missed by a pixel.',
      'classic choke.',
    ],
  },

  yellow: {
    danger: [
      'NO NO NO NO NO!!',
      'WHY IS IT SO FAST?!',
      'HELP!! SOMEBODY!!',
      "IT'S RIGHT BEHIND ME!!",
      'BOUNCE! BOUNCE FASTER!!',
      'WAIT WAIT WAIT!!',
      "I CAN'T SWIM!!",
      'STOP RISING!! PLEASE!!',
      'WHY IS IT PURPLE?!',
      'A-A-A-AHHHHH!!',
      'MY CORNERS ARE SHAKING!',
      'MOM!! COME PICK ME UP!!',
      'NOPE NOPE NOPE!!',
      'TOO CLOSE!! TOO CLOSE!!',
      "W-WHERE'S THE EXIT?!",
      "I'M TOO YOUNG TO SQUISH!",
      'HOLD ON!! HOLD ON!!',
      'OH BOY OH BOY OH BOY!!',
    ],
    blade: [
      '{killer}!! WAIT WAIT—',
      'W-WHY A BLADE, {killer}?!',
      'NOT ME!! NOT ME!!',
      'P-PLEASE, {killer}!!',
      "{killer}!! THAT'S SHARP!!",
      'NO SLICING!! NO!!',
      'BACK UP, {killer}!! BACK UP!',
      "DON'T CHOP ME, {killer}!!",
      'E-EXCUSE ME, {killer}?!',
      'I SURRENDER, {killer}!!',
      'MERCY!! MERCY, {killer}!!',
      'KEEP THAT AWAY!!',
      "S-STOP!! WE'RE FRIENDS!!",
    ],
    taunt: [
      'SORRY, {victim}!! IT SLIPPED!',
      'OH NO!! I HIT {victim}!!',
      "I DIDN'T MEAN TO!!",
      'WAIT!! I ACTUALLY WON?!',
      'YIKES!! WATCH OUT, {victim}!',
      'IT WAS AN ACCIDENT!!',
      'AHH!! GET IT OFF ME!!',
      'WHOOPS!! WHOOPS, {victim}!!',
      "DON'T BE MAD, {victim}!!",
      'I PANICKED, {victim}!!',
      'MY HANDS ARE SHAKING!!',
      'WAIT—DID I DO THAT?!',
      'I SWEAR I TRIPPED!!',
    ],
    react: [
      'OH NO!! NOT {victim}!!',
      "I'M NEXT!! I'M NEXT!!",
      '{victim}!! NOOOO!!',
      'LOOK OUT!! TOO LATE!!',
      'IT GOT {victim}!! RUN!!',
      "DON'T LOOK DOWN!!",
      "W-WE'RE ALL DOOMED!!",
      'POOR {victim}!! YIKES!!',
      'STAY UP! STAY UP!',
      'THAT ALMOST HIT ME!!',
      'OH MAN!! OH MAN!!',
      'FAST! TOO FAST!!',
      'SAVE YOURSELF!!',
    ],
    close: [
      'I CAN SEE THE TOP!! NO!!',
      'NOT AT THE FINISH!!',
      'WAIT!! ONE MORE INCH!!',
      'SO CLOSE!! SO CLOSE!!',
      'I WAS FIRST!! FIRST!!',
      'ALMOST!! NO!! ALMOST!!',
      'GRAB THE LINE!! GRAB IT!',
      'MY HEART!! MY HEART!!',
      "DON'T CHOKE! I CHOKED!!",
    ],
  },

  green: {
    danger: [
      "it's all flow, man...",
      'purple is a vibe.',
      'ride the wave, bro...',
      'peace out, tower.',
      'gnarly tide today.',
      'namaste, universe.',
      'return to the cosmos...',
      'catch ya next life.',
      'total wipeout, dude.',
      'just let it happen...',
      'mellow end, honestly.',
      'be one with the squish.',
      'far out, man...',
      'heavy swell today.',
      'no stress, just float.',
      'square to zen circle...',
      'cosmic nap time...',
      "surf's up, forever.",
    ],
    blade: [
      'no hard feelings, {killer}.',
      'all love, {killer}.',
      'rad swing, {killer}.',
      'harsh vibe, {killer}.',
      'peace to you, {killer}.',
      'whoa, sharp energy.',
      'forgive ya, {killer}.',
      'bad karma, {killer}...',
      'chill blade, {killer}.',
      'stay groovy, {killer}.',
      'not very zen, {killer}.',
      'heavy chop, dude.',
      "it's cool, {killer}.",
    ],
    taunt: [
      'cosmic bump, {victim}.',
      'just the flow, {victim}.',
      'good vibes only, {victim}.',
      'nothing heavy, {victim}.',
      'vibe check, {victim}.',
      'catch ya later, {victim}.',
      'fate chose me, bro.',
      'keep it mellow, {victim}.',
      'smooth slice, huh?',
      'universe said my turn.',
      'go with it, {victim}.',
      'namaste, {victim}.',
      'hang loose, {victim}.',
    ],
    react: [
      'rest easy, {victim}.',
      'heavy wipeout, {victim}.',
      'sending vibes, {victim}.',
      'whoa, gnarly drop.',
      'fly free, {victim}.',
      'bummer wave, {victim}.',
      'the tide takes all.',
      'pour one out, bro.',
      'gone too soon, {victim}.',
      'deep purple, man...',
      'keep floating, {victim}.',
      'whoa... cosmic.',
      'respect the wave.',
    ],
    close: [
      "it's the journey, man.",
      "winning's a construct.",
      'so close, still chill.',
      'peak view from here.',
      'the summit can wait.',
      'almost enlightened...',
      'no ego, no finish.',
      'good climb anyway.',
      'vibes beat trophies.',
    ],
  },

  orange: {
    danger: [
      'CLIP THAT!!',
      'Chat, this is CONTENT!',
      'SMASH LIKE TO SAVE ME!',
      'Great thumbnail tho!',
      'Chat, am I cooked?!',
      'Wait—check my angles!',
      'Going viral for THIS?!',
      'MODS! BAN THE FLOOD!',
      'Part 2 coming soon!',
      'Drop an F in chat!',
      "Don't unsub, guys!",
      "Purple isn't my brand!",
      'Keep rolling! Keep rolling!',
      "Sponsor won't like this...",
      'Rate this wipeout 1-10!',
      'Algorithm did me dirty!',
      'Hold on—new PB?!',
      'Like and sub anyway!',
    ],
    blade: [
      '{killer} is SO cancelled!',
      'MODS, ban {killer}!',
      'Stream sniped by {killer}!',
      '{killer} wants clout!',
      'No free promo, {killer}!',
      "Ratio'd by {killer}?!",
      'Expose {killer}!',
      '{killer} ruined the bit!',
      'Demonetized by {killer}!',
      'Collab denied, {killer}!',
      'Bad PR move, {killer}!',
      'Wait—not my good side!',
      'Unsubbed from {killer}!',
    ],
    taunt: [
      'GET CLIPPED, {victim}!',
      'Top 10 plays! Bye {victim}!',
      'Live audience went WILD!',
      'Put that in the montage!',
      "Ratio'd, {victim}!",
      'Thanks for the views!',
      'Highlight reel, {victim}!',
      'L + sliced, {victim}!',
      'New merch dropping now!',
      'Main character energy!',
      'Say hi to chat, {victim}!',
      '10/10 content right here!',
      'Clip it! Ship it!',
    ],
    react: [
      'Chat, spam F for {victim}!',
      'LIVE reaction to {victim}!',
      'Oof, bad look, {victim}!',
      "That's a montage clip!",
      'Big L for {victim}!',
      'Zoom in on {victim}!',
      'Rest in views, {victim}!',
      'Huge drama right now!',
      '{victim} fell off! Literally!',
      'Clickbait title locked!',
      "RIP {victim}'s channel!",
      "Who's clipping this?!",
      'Peak entertainment!',
    ],
    close: [
      'CLICKBAIT ENDING!!',
      'WE CHOKED AT FIRST!!',
      'NO! MY SPONSOR BONUS!',
      'No! My victory speech!',
      'Title: ALMOST WON!',
      'Views will go CRAZY!',
      'Wait—run that back!',
      'Cliffhanger! Stay tuned!',
      'So close to 1M views!',
    ],
  },

  pink: {
    danger: [
      'Tell my story...',
      'Remember me in pink!',
      'Cue the sad violins!',
      'My final curtain call...',
      'Adieu, cruel tower!',
      'Throw roses at my square!',
      'I faint! Catch me!',
      'How tragic! How chic!',
      'Purple clashes with me!',
      'A star fades too soon...',
      'Alas, poor fabulous me!',
      'Dim the lights, darling!',
      'What a dramatic exit!',
      'Save my best angle!',
      'Weep for me, world!',
      'Bring down the curtain!',
      'Oh, the sheer tragedy!',
      'My crown! Save my crown!',
    ],
    blade: [
      'Betrayed by {killer}!',
      'How dare you, {killer}!',
      'Foul villain, {killer}!',
      'A dagger! For MOI?!',
      "You're jealous, {killer}!",
      'Stealing my scene?!',
      'Et tu, {killer}?!',
      'Cruel fate! Cruel {killer}!',
      'My heart! Struck down!',
      'Upstaged by {killer}!',
      'Unforgivable, {killer}!',
      'The audacity, {killer}!',
      'Fie on thee, {killer}!',
    ],
    taunt: [
      'Exit, stage left!',
      'My spotlight, {victim}!',
      'Bow to the star, {victim}!',
      'Cut from the cast!',
      'Your scene is over!',
      'Encore? No, {victim}.',
      'Only room for one diva!',
      'Bravo to myself!',
      'Exit dramatically, dear!',
      'You were miscast, {victim}.',
      'Curtains for {victim}!',
      'Outshone again, {victim}!',
      'Take a bow, darling!',
    ],
    react: [
      'Look what I inspired!',
      '{victim} fell for ME!',
      "Don't steal my drama!",
      'How sad for MY mood!',
      'Stop copying my swoon!',
      'Eyes back on me, please!',
      "Oh! I'm devastated now!",
      '{victim} ruined my act!',
      'Now I simply must weep!',
      'Too dramatic, {victim}!',
      'A tragedy! About ME!',
      "I'm the real victim here!",
      'My nerves! Poor me!',
    ],
    close: [
      'Denied my grand finale!',
      'Act Five betrayal!',
      'No! My standing ovation!',
      'Tragic climax! Brilliant!',
      'So near the spotlight!',
      'My bouquet! Wasted!',
      'What a cruel plot twist!',
      'Robbed of my encore!',
      'Wait—cue the confetti!',
    ],
  },

  teal: {
    danger: [
      'Survival odds: 0.0%.',
      'Error 404: escape.',
      'My math was flawless.',
      'Suboptimal trajectory.',
      'Bounce angle off by 2°.',
      'Runtime exception.',
      'Gravity: 9.8 m/s².',
      'Statistically unlikely.',
      'Fluid velocity: rising.',
      'Note to self: jump more.',
      'Margin of error: 100%.',
      'Stack overflow.',
      'Critical bounce failure.',
      'Purple density: lethal.',
      'Rounding error. Fatal.',
      'Hypothesis: disproven.',
      'Logging this as a bug.',
      'Exit code: 1.',
    ],
    blade: [
      'Blade logic: flawed.',
      'Hitbox too large, {killer}.',
      'Unfair DPS, {killer}.',
      'Geometry compromised!',
      'Area halved by {killer}.',
      'Sharp edge detected.',
      'Vector mismatch, {killer}.',
      'Zero counterplay, {killer}.',
      'Patch {killer} please.',
      'Collision bug, {killer}.',
      'Bisected at 90 degrees.',
      'Invalid input, {killer}.',
      'Low-skill RNG, {killer}.',
    ],
    taunt: [
      '{victim} divided by 2.',
      'Q.E.D., {victim}.',
      'Optimal cut, {victim}.',
      'Calculated.',
      'Sample size: minus one.',
      'Precision: 99.9%.',
      '{victim} = undefined.',
      'Cleanly factored.',
      'Reduced {victim} by 50%.',
      'Outlier removed.',
      'Exact angle achieved.',
      'Expected result, {victim}.',
      'Zero wasted motion.',
    ],
    react: [
      'Predicted that at t-4s.',
      '{victim}: 0% survival.',
      'Data point logged.',
      'Classic gravity loss.',
      'Odds rise 14% for me.',
      'Poor vector, {victim}.',
      'Field down by 12.5%.',
      'Noted: avoid that wall.',
      'Within standard error.',
      'Gravity claims {victim}.',
      'Suboptimal path, {victim}.',
      'Sample size shrinking.',
      'Statistically tragic.',
    ],
    close: [
      'Delta to finish: 3px.',
      '99.4% complete. Pain.',
      'Off-by-one error!',
      'So close to Q.E.D.',
      'Peak variance. Unfair.',
      '0.2 seconds short.',
      'Decimal away from gold.',
      'Rounded down to defeat.',
      'Statistical anomaly!',
    ],
  },

  ivory: {
    danger: [
      'I say, how damp.',
      'Most inconvenient.',
      'Rather a bother, really.',
      'Oh dear. My good tweed.',
      'Well, this is untidy.',
      'Quite the puddle below.',
      'Time for tea, I suppose.',
      'Terribly rude weather.',
      'Mind the purple, please.',
      'A spot of trouble, hmm.',
      'Do excuse my exit.',
      "One's monocle is fogged.",
      'Rather brisk descent.',
      'Heavens above, how messy.',
      "I'll see myself out.",
      'Not quite cricket, this.',
      'What a dreadful rush.',
      'Cheerio, then.',
    ],
    blade: [
      'How rude, {killer}.',
      'Poor manners, {killer}.',
      'No need for cutlery.',
      'Steady on, {killer}.',
      'Really, {killer}. Honestly.',
      'Quite uncalled for.',
      'A bit sharp, {killer}.',
      'Hardly polite, {killer}.',
      'Most unseemly, {killer}.',
      'Such uncivil behaviour.',
      'Do mind the trim.',
      'Not done, {killer}.',
      "I'm quite cross now.",
    ],
    taunt: [
      'Terribly sorry, {victim}.',
      'Pardon me, {victim}.',
      'Do forgive me, {victim}.',
      'A tidy trim, {victim}.',
      'Excuse my reach, {victim}.',
      'All in good sport.',
      'After you, {victim}.',
      'Nothing uncivil meant.',
      'Good day, {victim}.',
      'My apologies, dear chap.',
      'Quite neat, if I may.',
      'Off you pop, {victim}.',
      'Cheerio, {victim}.',
    ],
    react: [
      'Oh dear, poor {victim}.',
      'What a pity, {victim}.',
      'Chin up, {victim}.',
      'How unfortunate.',
      'Mind your step, {victim}.',
      'A dreadfully soggy end.',
      'Good show anyway, {victim}.',
      'Farewell, dear {victim}.',
      'Rather a spill, that.',
      'My word, how sudden.',
      'Brave effort, {victim}.',
      'Tsk. Most regrettable.',
      'Rest well, {victim}.',
    ],
    close: [
      'So near, yet so damp.',
      'Almost had tea at top.',
      'A whisker from victory.',
      'Second is quite proper.',
      'One bounce shy. Oh well.',
      'Nearly crossed the tape.',
      'Pipped at the post.',
      'How teasingly close.',
      'Dignity over first place.',
    ],
    parry: [
      'Back off, you ghastly goo.',
      'Not on my watch, purple.',
      'Know your place, puddle.',
      'A firm cuff sorts it out.',
      'Good heavens, do sit down.',
      'Manners, you purple brute!',
      'One does not touch tweed.',
      'Off with you, foul tide!',
      'I still have my backhand.',
      'Begone! Shoo! Honestly.',
      'Simply dreadful form.',
      'Tea first. Purple never.',
      'Right on the chin! Bravo!',
      'A brisk slap does wonders.',
    ],
  },
};

export const PAIRS = {
  red: {
    blue: {
      blade: [
        'NOT BLUE! ANYONE BUT BLUE!',
        'WIPE THAT SMIRK OFF, BLUE!',
        'STOP BEING CALM, BLUE!!',
      ],
      taunt: [
        'STAY QUIET NOW, BLUE!',
        'CHILL ABOUT THAT, BLUE!',
        'FINALLY! BEAT YOU, BLUE!',
      ],
      react: [
        'YES!! BLUE IS OUT!!',
        "WHO'S COOL NOW, BLUE?!",
      ],
    },
    yellow: {
      blade: [
        'HOW DID YELLOW GET ME?!',
        'EVEN YELLOW?! UNREAL!',
        'YELLOW! STOP SHAKING!',
      ],
      taunt: [
        'STOP CRYING, YELLOW!',
        'TOO LOUD, YELLOW! BYE!',
        'BOO! HAHA! BYE YELLOW!',
      ],
      react: [
        'QUIT SCREAMING, YELLOW!',
        'KNEW YELLOW WOULD FOLD!',
      ],
    },
    green: {
      blade: [
        'WAKE UP, GREEN! CHEATER!',
        'SLICED BY A HIPPIE?! NO!',
      ],
      taunt: [
        'VIBE CHECK FAILED, GREEN!',
        'GO NAP IN THE FLOOD, GREEN!',
      ],
      react: [
        'TOO SLOW, SURFER BOY!',
      ],
    },
    orange: {
      blade: [
        'TURN OFF THE CAM, ORANGE!',
        'STOP FILMING ME, ORANGE!',
        'GET OUTTA MY FRAME, ORANGE!',
      ],
      taunt: [
        'CLIP THIS, ORANGE! HA!',
        'MY SHOW NOW, ORANGE!',
        'RATIO THAT, ORANGE!',
      ],
      react: [
        "NOBODY'S WATCHING, ORANGE!",
        'STEALING YOUR SUBS, ORANGE!',
      ],
    },
    pink: {
      blade: [
        'QUIT BOWING, PINK!',
        'DROP THE ACT, PINK!',
      ],
      taunt: [
        'CURTAIN CLOSED, PINK!',
        'NOT ABOUT YOU, PINK!',
      ],
      react: [
        'ENOUGH SPEECHES, PINK!',
      ],
    },
    teal: {
      blade: [
        'NERD! FIX YOUR MATH, TEAL!',
        'CALCULATE MY RAGE, TEAL!',
      ],
      taunt: [
        'CRUNCH THOSE ODDS, TEAL!',
        'NERD DOWN! BYE TEAL!',
      ],
      react: [
        "MATH COULDN'T SAVE TEAL!",
      ],
    },
    ivory: {
      blade: [
        "DON'T 'MASTER' ME, IVORY!",
        'POLITE CHEATER, IVORY!',
      ],
      taunt: [
        "TEA TIME'S OVER, IVORY!",
        'OUTTA THE WAY, GRAMPS!',
      ],
      react: [
        'TOO POLITE TO LIVE, IVORY!',
      ],
    },
  },

  blue: {
    red: {
      blade: [
        'chill, red.',
        'mad still?',
        'deep breaths.',
      ],
      taunt: [
        'stay mad.',
        'too loud.',
        'relax, red.',
      ],
      react: [
        'yell louder.',
        'still rigged?',
      ],
    },
    yellow: {
      blade: [
        'whoa, yellow.',
        'shaky cut.',
      ],
      taunt: [
        'breathe, yellow.',
        'calm down now.',
      ],
      react: [
        'less screaming.',
      ],
    },
    green: {
      blade: [
        'nice, green.',
        'fair, bro.',
        'later, green.',
      ],
      taunt: [
        'sorry, green.',
        'peace, green.',
        'still friends.',
      ],
      react: [
        'bye, bud.',
        'rough wave, green.',
      ],
    },
    orange: {
      blade: [
        'cool clip.',
        'mute orange.',
      ],
      taunt: [
        'stream ended.',
        'unsubscribed.',
      ],
      react: [
        'quiet at last.',
      ],
    },
    pink: {
      blade: [
        'extra, pink.',
        'okay, diva.',
      ],
      taunt: [
        'less drama.',
        'scene over.',
      ],
      react: [
        'big exit, pink.',
      ],
    },
    teal: {
      blade: [
        'good math.',
        'nice angle.',
      ],
      taunt: [
        'bad odds, teal.',
        'check the math.',
      ],
      react: [
        'miscalculated.',
      ],
    },
    ivory: {
      blade: [
        'cheers, ivory.',
        'classy cut.',
      ],
      taunt: [
        'pardon, ivory.',
        'my tea now.',
      ],
      react: [
        'tough, old man.',
      ],
    },
  },

  yellow: {
    red: {
      blade: [
        "RED!! DON'T YELL AT ME!!",
        'AHH!! RED HAS A BLADE!!',
        "I'M SORRY RED!! PLEASE!!",
      ],
      taunt: [
        'OH NO!! RED WILL BE MAD!!',
        "I HIT RED!! I'M DOOMED!!",
        "D-DON'T REMATCH ME, RED!!",
      ],
      react: [
        "RED FELL?! DON'T LOOK!!",
        "PHEW!! RED CAN'T YELL NOW!",
      ],
    },
    blue: {
      blade: [
        'BLUE!! HOW ARE YOU CALM?!',
        'S-SCARY QUIET, BLUE!!',
      ],
      taunt: [
        'ARE YOU MAD, BLUE?! TELL ME!',
        "BLUE DIDN'T EVEN BLINK!!",
      ],
      react: [
        'BLUE!! WHY NO SCREAMING?!',
      ],
    },
    green: {
      blade: [
        'GREEN!! NOT CHILL!! NOT!!',
        'B-BAD VIBES, GREEN!!',
      ],
      taunt: [
        'GREEN!! BAD KARMA!! AHH!!',
        'I RUINED YOUR VIBE, GREEN!!',
      ],
      react: [
        "GREEN!! SWIM!! DON'T FLOAT!",
      ],
    },
    orange: {
      blade: [
        "DON'T CLIP THIS, ORANGE!!",
        'ORANGE!! DELETE THAT!!',
      ],
      taunt: [
        'ORANGE!! BLUR MY FACE!!',
        "DON'T CANCEL ME, ORANGE!!",
      ],
      react: [
        'ORANGE!! DROP THE CAMERA!!',
      ],
    },
    pink: {
      blade: [
        'PINK!! NO MONOLOGUE!! RUN!!',
        'S-SPARE ME, PINK!!',
      ],
      taunt: [
        'GREAT EXIT, PINK!! TRULY!!',
        "I RUINED PINK'S ACT!! NO!!",
      ],
      react: [
        'PINK!! STOP BOWING!! RUN!!',
      ],
    },
    teal: {
      blade: [
        'TEAL!! YOU PROMISED!!',
        'WHAT WERE THE ODDS, TEAL?!',
        'TEAL!! NOT MY BUDDY!!',
      ],
      taunt: [
        'OH NO!! I CUT TEAL!!',
        "WHO'LL DO MATH NOW, TEAL?!",
        'TEAL!! CHECK MY PULSE!!',
      ],
      react: [
        'TEAL!! WHAT DO I DO NOW?!',
        "IF TEAL FELL, I'M TOAST!!",
      ],
    },
    ivory: {
      blade: [
        'IVORY!! SO POLITE!! HELP!!',
        'T-TOO FANCY, IVORY!!',
      ],
      taunt: [
        'EXCUSE ME, IVORY!! SORRY!!',
        "I SPILLED IVORY'S TEA!!",
      ],
      react: [
        'IVORY!! MIND YOUR TWEED!!',
      ],
    },
  },

  green: {
    red: {
      blade: [
        'whoa, big anger, red.',
        'breathe, red, seriously.',
      ],
      taunt: [
        'chill out, red, take five.',
        'too tense, red, relax.',
      ],
      react: [
        'red needs yoga, man...',
      ],
    },
    blue: {
      blade: [
        'all good, blue, bro.',
        'smooth cut, blue...',
        'catch ya, blue.',
      ],
      taunt: [
        'my bad, blue, love ya.',
        'still cool, blue?',
        'see ya next wave, blue.',
      ],
      react: [
        'nooo, my chill bro blue.',
        'save me a cloud, blue.',
      ],
    },
    yellow: {
      blade: [
        'whoa, jittery blade, yellow.',
        'breathe, yellow, all good.',
      ],
      taunt: [
        'shhh, yellow, all zen now.',
        'relax, yellow, no stress.',
      ],
      react: [
        'poor tense yellow...',
      ],
    },
    orange: {
      blade: [
        'sick clip, orange! subbed.',
        'best streamer, orange...',
        'still watching, orange!',
      ],
      taunt: [
        'sorry orange, huge fan!',
        'clip that for me, orange.',
        'still your #1 viewer, bro.',
      ],
      react: [
        'nooo, my favorite stream!',
        'dropping an F, orange...',
      ],
    },
    pink: {
      blade: [
        'wild theater, pink.',
        'love the passion, pink.',
      ],
      taunt: [
        'exit the stage, pink...',
        'mellow out, pink, dude.',
      ],
      react: [
        'gnarly monologue, pink.',
      ],
    },
    teal: {
      blade: [
        'too much math, teal.',
        'calculated vibe, teal.',
      ],
      taunt: [
        'feel the wave, not math.',
        'let go of numbers, teal.',
      ],
      react: [
        "can't calculate the cosmos.",
      ],
    },
    ivory: {
      blade: [
        'classy slice, ivory.',
        'stay classy, ivory.',
      ],
      taunt: [
        'chill tea time, ivory.',
        'peace, master ivory.',
      ],
      react: [
        'respect to the elder.',
      ],
    },
  },

  orange: {
    red: {
      blade: [
        "Red's stealing my spotlight!",
        'Stop yelling over me, Red!',
        'Red is clout chasing!',
      ],
      taunt: [
        'MY stream, Red! Sit down!',
        'Clip Red raging! HUGE!',
        "Louder isn't viral, Red!",
      ],
      react: [
        'Red raged right into purple!',
        'Main channel stays LIVE!',
      ],
    },
    blue: {
      blade: [
        'Blue, say SOMETHING! Boring!',
        'Zero energy from Blue!',
      ],
      taunt: [
        "Wake up, Blue! You're live!",
        'Blue got ZERO views!',
      ],
      react: [
        'Blue fell with zero hype.',
      ],
    },
    yellow: {
      blade: [
        'Yellow just went ROGUE!',
        "Yellow's audio is peaking!",
      ],
      taunt: [
        "Yellow's panic = views!",
        'Lower your mic, Yellow!',
      ],
      react: [
        'Yellow scream montage soon!',
      ],
    },
    green: {
      blade: [
        'Green?! My ONLY viewer?!',
        "Wait—don't unsub, Green!",
        "Green, that's mod abuse!",
      ],
      taunt: [
        'Sorry Green! VIP forever!',
        'Keep watching, Green! Pls!',
        'Shoutout to my fan Green!',
      ],
      react: [
        'NO! My viewer count hit 0!',
        'Green! Come back to chat!',
      ],
    },
    pink: {
      blade: [
        "Pink's farming drama!",
        'Pink stole my camera!',
      ],
      taunt: [
        'Less theater, more views!',
        "Pink's era is OVER!",
      ],
      react: [
        "Pink's crying for clout!",
      ],
    },
    teal: {
      blade: [
        'Stop fact-checking me, Teal!',
        "MODS, mute Teal's math!",
        'Teal ruined my fake stats!',
      ],
      taunt: [
        'I have 10M subs, Teal! Bye!',
        'Count THAT slice, Teal!',
        'No math in my chat, Teal!',
      ],
      react: [
        "Teal's odds didn't help!",
        'Fact-check THAT fall, Teal!',
      ],
    },
    ivory: {
      blade: [
        'Grandpa Ivory got hands!',
        "Ivory's going viral!",
      ],
      taunt: [
        'Out with the old, Ivory!',
        "Ivory doesn't know chat!",
      ],
      react: [
        'Press F for fancy Ivory!',
      ],
    },
  },

  pink: {
    red: {
      blade: [
        'Such barbaric rage, Red!',
        'Red, you brute! I swoon!',
      ],
      taunt: [
        'Silence that roar, Red!',
        'So uncouth, Red. Exit!',
      ],
      react: [
        'Red fell from envy of ME!',
      ],
    },
    blue: {
      blade: [
        'Cold-hearted Blue! Cruel!',
        "Blue won't even weep!",
      ],
      taunt: [
        'Show some passion, Blue!',
        'Too dull for my stage!',
      ],
      react: [
        'Blue fell? Barely dramatic!',
      ],
    },
    yellow: {
      blade: [
        "Yellow, don't shriek at me!",
        'Struck by a nervous wreck!',
      ],
      taunt: [
        'Calm thy nerves, Yellow!',
        'Leave fainting to ME!',
      ],
      react: [
        'Yellow wept for MY beauty!',
      ],
    },
    green: {
      blade: [
        'Green, this is NO chill!',
        'Too casual a betrayal!',
      ],
      taunt: [
        'Wake up, Green! Applaud!',
        'No loafers in my play!',
      ],
      react: [
        'Green drifted from my glow!',
      ],
    },
    orange: {
      blade: [
        'Film my tragedy, Orange!',
        'Orange, get my good side!',
      ],
      taunt: [
        "I'm the real star, Orange!",
        'Theater beats streams!',
      ],
      react: [
        'Orange streamed for ME!',
      ],
    },
    teal: {
      blade: [
        'Teal! Where is the poetry?!',
        'How clinical! How cold!',
      ],
      taunt: [
        'Measure THIS drama, Teal!',
        'Art defeats math, Teal!',
      ],
      react: [
        'Teal failed to study ME!',
      ],
    },
    ivory: {
      blade: [
        'Ivory! To fall by thy hand!',
        'Oh Ivory! I swoon! Catch me!',
        'Cut by my Ivory! Pure bliss!',
      ],
      taunt: [
        'Forgive me, dearest Ivory!',
        'My heart breaks, Ivory!',
        'Parting is sweet, Ivory...',
      ],
      react: [
        'NO! My darling Ivory! Wait!',
        'Ivory! I shall weep forever!',
      ],
    },
  },

  teal: {
    red: {
      blade: [
        "Red's volume: 110 decibels.",
        "Rage increased Red's luck.",
      ],
      taunt: [
        'Anger ≠ skill, Red.',
        "Red's pulse: 190 bpm.",
      ],
      react: [
        "Red's bounce was flawed.",
      ],
    },
    blue: {
      blade: [
        "Blue's efficiency: 98%.",
        'Minimal effort, max cut.',
      ],
      taunt: [
        "Even Blue can't dodge math.",
        "Blue's velocity: zero now.",
      ],
      react: [
        'Blue showed 0% panic.',
      ],
    },
    yellow: {
      blade: [
        "Yellow! 0.1% odds you'd win!",
        'Good swing, Yellow. Proud.',
        'Stay safe up there, Yellow.',
      ],
      taunt: [
        'Sorry Yellow. 99% fatal.',
        'Relax, Yellow. Odds: 0%.',
        'I hated cutting Yellow...',
      ],
      react: [
        "No! Yellow's odds hit 0%!",
        'I tried to warn Yellow...',
      ],
    },
    green: {
      blade: [
        "Green's luck defies physics.",
        'Pure random walk, Green.',
      ],
      taunt: [
        "Vibes aren't a unit, Green.",
        'Zero effort, zero survival.',
      ],
      react: [
        "Green's drag factor: max.",
      ],
    },
    orange: {
      blade: [
        'Orange, you have 1 viewer.',
        "Orange, that's NOT 10M!",
        'Inflated stats, Orange.',
      ],
      taunt: [
        'Corrected your count: 0.',
        'Actual views: 1, Orange.',
        'Fact-checked you, Orange.',
      ],
      react: [
        "Orange's retention: 0%.",
        'Orange rounded up again.',
      ],
    },
    pink: {
      blade: [
        "Pink's drama: 300% excess.",
        'Theatrical, yet effective.',
      ],
      taunt: [
        'Less drama, more physics.',
        "Pink's tragedy: predictable.",
      ],
      react: [
        "Pink's fall wasn't about me.",
      ],
    },
    ivory: {
      blade: [
        'Impressive form, Ivory.',
        'Polite yet 100% lethal.',
      ],
      taunt: [
        'Age factor: +5% lag, Ivory.',
        'Efficient cut, Ivory.',
      ],
      react: [
        'Respectable run, Ivory.',
      ],
    },
  },

  ivory: {
    red: {
      blade: [
        'Calm down, Master Red.',
        'Inside voice, Master Red.',
      ],
      taunt: [
        'Manners, Master Red.',
        'Do settle down, Master Red.',
      ],
      react: [
        'Loud to the end, Master Red.',
      ],
    },
    blue: {
      blade: [
        'Well struck, Master Blue.',
        'So quiet, Master Blue.',
      ],
      taunt: [
        'My apologies, Master Blue.',
        'Fair contest, Master Blue.',
      ],
      react: [
        'Stoic as ever, Master Blue.',
      ],
    },
    yellow: {
      blade: [
        'Steady, Master Yellow.',
        'Deep breath, Master Yellow.',
      ],
      taunt: [
        'Do not fret, Master Yellow.',
        'Pardon me, Master Yellow.',
      ],
      react: [
        'Poor nervous Master Yellow.',
      ],
    },
    green: {
      blade: [
        'Most relaxed, Master Green.',
        "A 'vibe', Master Green?",
      ],
      taunt: [
        'Drift gently, Master Green.',
        'Rest well, Master Green.',
      ],
      react: [
        'So serene, Master Green.',
      ],
    },
    orange: {
      blade: [
        'Master Orange, who is chat?',
        'Stop filming, Master Orange.',
      ],
      taunt: [
        'Quiet now, Master Orange.',
        'Excuse me, Master Orange.',
      ],
      react: [
        'Dear me, Master Orange fell.',
      ],
    },
    pink: {
      blade: [
        'Oh my. Miss Pink, really.',
        'Ahem. Sharp, Miss Pink.',
        "Miss Pink... I'm flustered.",
      ],
      taunt: [
        'Dreadfully sorry, Miss Pink.',
        'Pardon, Miss Pink. Ahem.',
        'Do forgive an old fool.',
      ],
      react: [
        'Oh goodness. Poor Miss Pink.',
        'Ahem. Farewell, Miss Pink.',
      ],
    },
    teal: {
      blade: [
        'Clever angle, Master Teal.',
        'Sharp work, Master Teal.',
      ],
      taunt: [
        'Well played, Master Teal.',
        'Pardon my odds, Master Teal.',
      ],
      react: [
        'Bright lad, Master Teal.',
      ],
    },
  },
};
