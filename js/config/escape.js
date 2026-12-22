// Lines for the Grab (a hand out of the purple) and for the rare race in which the
// finish line wakes up. Presentation only. Voices: see personas.js.
//
//   held     in the hand, nobody has come yet ({by}: the racer nearest to help, may be empty)
//   saved    freed; {by} did it
//   rescuer  the answer of the one who bumped them free; {to} is the freed racer
//   wake     the finish line just opened its eyes
//   way      the wall broke open
//   board    first into the camper van
//   checker  last words, killed by the finish line
//   left     the van drove off without them
// Bubbles hold about 26 characters.
export const ESCAPE = {
  red: {
    held: ['LET GO OF ME!!', 'HANDS OFF! HANDS OFF!', 'I WILL BITE YOU!', 'SOMEBODY HIT IT!'],
    saved: ['I HAD IT HANDLED!', 'I LOOSENED IT FIRST!', 'FINE! THANKS, {by}!', 'WE NEVER SPEAK OF THIS!'],
    rescuer: ['YOU OWE ME, {to}!', 'THAT WAS AN ACCIDENT!', "WATCH IT! I'M DRIVING!", 'MOVE NEXT TIME!'],
    wake: ['THE FINISH IS ALIVE?!', 'WHO TAUGHT IT TO LOOK?!', 'THAT IS CHEATING!'],
    way: ['I LOOSENED THAT WALL!', 'WALL! FINALLY! A GOOD ONE!'],
    board: ['DRIVE! DRIVE! DRIVE!', 'SHOTGUN!!', 'WHY IS IT SO SLOW?!'],
    checker: ['BEATEN BY A TABLECLOTH?!', 'I WAS WINNING!', 'FINISH LINES CAN BITE?!'],
    left: ['COME BACK HERE!!', 'I WANTED TO WALK!'],
  },
  blue: {
    held: ['um. help.', 'bit stuck.', 'this is a hand.', 'whenever you like.'],
    saved: ['thanks, {by}.', 'cool. free.', 'owe you one, {by}.', 'was getting comfy.'],
    rescuer: ['bumped you. sorry.', "don't mention it.", 'you looked stuck.', 'yep.'],
    wake: ['it blinked.', 'that was the exit.', 'huh. eyes.'],
    way: ['oh. a door.', 'left it is. or right.'],
    board: ['nice van.', 'window seat.', 'any music?'],
    checker: ['so close.', 'checkers. ok.', 'beaten by a floor.'],
    left: ['i like walking.', 'there goes the van.'],
  },
  yellow: {
    held: ['IT HAS FINGERS!!', "HELP!! IT'S HOLDING ME!!", "WHY IS IT WARM?!", 'ANYBODY!! PLEASE!!'],
    saved: ['{by}!! I LOVE YOU!!', "I'M FREE!! I'M FREE!!", 'THANK YOU THANK YOU!!', 'I FELT THE THUMB!!'],
    rescuer: ["I JUST FELL ON YOU!!", 'D-DID I HELP?!', 'RUN, {to}!! RUN!!', "I'M A HERO?! OH NO!!"],
    wake: ['IT HAS EYES!! TWO!!', 'NOT THE FINISH TOO!!', 'WHERE DO WE GO?!'],
    way: ['A HOLE!! A GOOD HOLE!!', 'I NEVER LOVED A WALL SO!!'],
    board: ['LOCK THE DOORS!!', 'SEATBELTS!! SEATBELTS!!', 'IS THE VAN ALIVE TOO?!'],
    checker: ['THE FINISH ATE ME!!', 'IT WAS ON THE LIST!!', 'I WAS ALMOST THERE!!'],
    left: ['WAIT FOR ME!! PLEASE!!', "I'M STILL HERE!!"],
  },
  green: {
    held: ['Firm handshake, man...', "It just wants a hug.", 'Little help, dude?', "I'm being held, bro."],
    saved: ['Good karma, {by}.', 'That was beautiful, {by}.', 'Bye, hand. No hard feelings.', 'Free as a bird, man.'],
    rescuer: ['We all need a bump, man.', 'Flow on, {to}.', "That's what friends do.", 'The universe bumped you.'],
    wake: ['Finish line woke up, man.', 'Morning, finish line.', 'Whoa. It can see us.'],
    way: ['The wall opened up, man.', 'When one door closes...'],
    board: ['Oh, this van is ME, dude.', 'Road trip, man...', 'Smells like home in here.'],
    checker: ['Black and white. Too harsh.', 'I met the end, man.', 'It was the finish. Truly.'],
    left: ['Vans come, vans go.', "It's a nice evening, man."],
  },
  orange: {
    held: ["CHAT, I'M BEING GRABBED!", 'THIS IS NOT A BIT!', 'CLIP IT AND CALL HELP!', 'WORST COLLAB EVER!'],
    saved: ['{by} WITH THE SAVE!!', 'WHAT A COLLAB, {by}!', 'CHAT! WE ARE SO BACK!', 'FOLLOW {by}, EVERYBODY!'],
    rescuer: ['SAVED {to}! ON STREAM!', 'HERO CLIP! HERO CLIP!', 'THAT IS THE THUMBNAIL!', 'DID WE GET THAT, CHAT?!'],
    wake: ['PLOT TWIST, CHAT!!', 'THE FINISH HAS A FACE!!', 'NOBODY TOUCH THAT DIAL!'],
    way: ['SECRET LEVEL, CHAT!!', 'EASTER EGG!! GO! GO!'],
    board: ['VAN LIFE ARC, CHAT!!', 'TOUR BUS! FINALLY!', 'BYE, TOWER! SUBSCRIBE!'],
    checker: ['CANCELLED BY THE FINISH!', 'THE ENDING ENDED ME!', 'WORST FINALE EVER!!'],
    left: ['THEY LEFT THE STAR!!', 'CLIFFHANGER, CHAT...'],
  },
  pink: {
    held: ['Unhand me, you BRUTE!', 'Not the gown!', 'A hero! I need a hero!', 'It holds me! It ADORES me!'],
    saved: ['My HERO, {by}!', '{by}! You came for ME!', 'I shall write you a role!', 'Freed! Cue the violins!'],
    rescuer: ['Fear not! I have ARRIVED!', 'You may thank me nightly!', 'I saved you! Beautifully!', 'Rise, {to}! Act Two!'],
    wake: ['The finish has EYES!', 'Betrayed by the ENDING!', 'A second villain! Bravo!'],
    way: ['A secret passage! At last!', 'Stage left! Everyone!'],
    board: ['My carriage! It is... beige.', 'Drive on! Do not look back!', 'And SCENE!'],
    checker: ['Slain by the final act!', 'The ending killed the star!', 'So close to my applause!'],
    left: ['They forgot the LEAD!', 'I shall wave. Tragically.'],
  },
  teal: {
    held: ['Mobility: 0%.', 'Requesting one collision.', '1.5 seconds. Please hurry.', 'It has five... four fingers.'],
    saved: ['Rescue confirmed, {by}.', 'Debt logged: {by}, 1.', 'Odds of that: 38%.', 'Thank you. Recalculating.'],
    rescuer: ['Collision: useful.', 'You are welcome, {to}.', 'Impulse transferred.', 'I aimed. Roughly.'],
    wake: ['Finish line: hostile.', 'My map did not say that.', 'Exits left: 0.'],
    way: ['Exits left: 1.', 'Undocumented door found.'],
    board: ['Capacity: 8. Good.', 'Leaving on schedule.', 'Survival odds: 97%.'],
    checker: ['Wrong square. 50% chance.', 'Error: finish finished me.', '64 px short.'],
    left: ['Missed it by 4 seconds.', 'Next van: never.'],
  },
  ivory: {
    held: ['I say. Do let go.', 'We have not been introduced.', 'Assistance, if convenient.', 'Mind the waistcoat.'],
    saved: ['Most kind, {by}.', 'Much obliged, {by}.', 'I shall send a card.', 'Good heavens. Thank you.'],
    rescuer: ['Think nothing of it, {to}.', 'Up you get, {to}.', 'One does what one can.', 'Do mind the hands.'],
    wake: ['I say. It is looking at us.', 'How very unsporting.', 'Is that my old board?'],
    way: ['After you. Quickly, please.', 'A side door. How civilised.'],
    board: ['Is there tea aboard?', 'Drive on, my good man.', 'Quite roomy, really.'],
    checker: ['Taken on b1. Naturally.', 'Checkmate. Well played.', 'By my own squares. Dear me.'],
    left: ['I shall wait for the next.', 'One prefers the train.'],
  },
};

// Shouted in the talk box right after the finish wakes: nobody knows what to do.
// The first two still in the race who have a line here speak, in seed order.
export const PANIC = {
  red: "THE EXIT IS LOOKING AT ME! I DON'T LIKE THE EXIT ANYMORE!",
  blue: 'so. purple below. finish above. any ideas.',
  yellow: 'PURPLE DOWN THERE!! CHECKERS UP THERE!! WHERE IS THERE?!',
  green: "Two monsters, one hallway. That's a lot of feelings, man.",
  orange: "Chat, vote now! Up or down?! They're BOTH bad!",
  pink: 'Trapped between two villains! Finally, a proper third act!',
  teal: 'Purple below, finish above. Safe area: this. Shrinking.',
  ivory: 'It appears we are the filling of a rather nasty sandwich.',
};

// The race after a van race (memoryTalks, kind `van`): turn 0 is somebody who got away, turn 1 somebody else.
export const VAN_MEMORY = {
  red: [['WE ESCAPED IN A VAN LAST RACE! WHY ARE WE BACK HERE?!'], ['BECAUSE NOBODY LETS ME DRIVE!'], ['IT SMELLED LIKE SOUP ANYWAY!']],
  blue: [['we got away last race. in a van.'], ['and then.'], ['came back. forgot my plant.']],
  yellow: [['WE GOT OUT!! IN THE VAN!! WHO TURNED AROUND?!'], ['I FELL ASLEEP!! I WOKE UP IN THE STALLS!!'], ["IS THE FINISH LINE STILL MAD AT US?! DON'T LOOK AT IT!!"]],
  green: [['We had a van, man. We were free.'], ['Yeah. Then the road was a circle, dude.'], ['Most roads are. I used to be one.']],
  orange: [['Chat, last race we ESCAPED! In a VAN! And came BACK!'], ['Season two, baby! The contract was very clear!'], ['Nobody read the contract! Classic us!']],
  pink: [['We fled into the sunset! And yet, here I stand!'], ['The audience demanded an encore, darling.'], ['They ALWAYS do. It is exhausting. Is my light good?']],
  teal: [['Last race we left by van. Yet our distance to here is 0.'], ['I kept the receipt. We drove in one large circle.'], ['Fuel used: all of it. Distance won: none.']],
  ivory: [['A lovely drive last race. I had rather hoped to keep going.'], ['One did leave the kettle on.'], ['Ah. Then we had no choice.']],
};
