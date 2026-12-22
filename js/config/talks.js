// Conversations between the racers, shown one line at a time in the talk box while
// nothing else happens. Presentation only (planned in core/Talks.js).
//
// Script format: "# id | when" starts a talk, then "speaker: line".
//   when  all    everyone is still in the race
//         loss   somebody was just eliminated; {dead} is that racer
//         final  the season final (view.memory.final)
// Keep lines short (see LIMITS): two rows in the box. A talk that names a racer is
// only used while that racer is alive.
//
// Threads that run through the scripts, so the characters stay the same people:
//   red     47 complaints about walls, afraid of moths, once saw a good duck
//   blue    a plastic plant called plant, hums a song he only half knows
//   yellow  an alphabetical list of fears, sleeps with two lights on
//   green   used to be a circle, thinks the purple is just full of feelings
//   orange  three viewers: Green, his mom and a bot
//   pink    a play in nine acts; adores Ivory
//   teal    a spreadsheet of everyone's odds; rounds Yellow's up to be kind
//   ivory   square b1 of an old chessboard; tea at four; "one corrects"
import { VAN_MEMORY } from './escape.js';

export const LIMITS = { red: 66, yellow: 66, teal: 72, default: 82 };

const SCRIPT = `
# red-blue-1
red: BLUE! STOP BEING SO CALM! IT'S MAKING ME ANGRY!
blue: everything makes you angry.
red: NAME ONE THING!
blue: walls. floors. tuesdays.
red: TUESDAYS KNOW WHAT THEY DID!

# red-blue-2
red: ADMIT IT! YOU THINK I'M TOO LOUD!
blue: what?
red: I SAID YOU THINK I'M TOO LOUD!
blue: can't hear you.
red: I SAID... OH. VERY FUNNY.
blue: it was.

# red-blue-3
blue: can i ask you something.
red: NO! ...WHAT?
blue: who do you yell at when you're alone.
red: ...THE FRIDGE.
blue: does it help.
red: IT HUMS BACK. IT'S NICE, ACTUALLY.

# red-yellow-1
yellow: R-RED?! YOU'RE NOT MAD AT ME, RIGHT?!
red: WHY WOULD I BE MAD?!
yellow: YOU'RE YELLING!!
red: THIS IS MY INDOOR VOICE!
yellow: WHAT'S YOUR OUTDOOR VOICE?!
red: NOBODY HAS SURVIVED IT!

# red-yellow-2
red: YELLOW! STAY NEXT TO ME!
yellow: W-WHY?!
red: WHEN THE PURPLE COMES, YOU SCREAM. YOU'RE MY ALARM!
yellow: I'M ALREADY SCREAMING!!
red: THEN IT'S WORKING!

# red-yellow-3
yellow: WHAT ARE YOU AFRAID OF, RED?!
red: NOTHING!
yellow: NOT EVEN A LITTLE?!
red: ...MOTHS.
yellow: MOTHS?!
red: THEY'RE DUSTY AND THEY DON'T LISTEN!

# red-green-1
green: You've got a lot of heat in you, man. Let it out.
red: I'M LETTING IT OUT RIGHT NOW!
green: Yeah... maybe keep a little of it in.

# red-green-2
red: HOW ARE YOU NEVER ANGRY?!
green: I was angry once, man. Long summer.
red: WHAT HAPPENED?!
green: Nothing. That's what made me so angry.

# red-green-3
green: Breathe with me, Red. In... and out...
red: I DON'T HAVE LUNGS! I'M A SQUARE!
green: Whoa. Then who's been breathing?
red: ...WHO'S BEEN BREATHING, GREEN?!

# red-orange-1
orange: Red! Say something for the stream!
red: GET THAT CAMERA OUT OF MY FACE!
orange: And THAT'S the clip, everybody!
red: DELETE IT!
orange: It has eleven views! You're my biggest video!
red: ...ELEVEN? WHAT ARE THEY SAYING?

# red-orange-2
red: THE CAMERA LOVES ME MORE!
orange: Bro, it's MY camera. It's pointing at ME.
red: THEN WHY AM I IN EVERY VIDEO?!
orange: You're shouting BEHIND me in every video!

# red-orange-3
orange: Red, real talk. No stream. Are you okay?
red: WHO TOLD YOU TO ASK THAT?!
orange: Nobody! It's just... you yelled at a door for an hour.
red: IT SAID PULL! I PUSHED! WE BOTH SAID THINGS!

# red-pink-1
pink: Red, darling, your rage has such... presence!
red: IT'S NOT PRESENCE! I'M FURIOUS!
pink: Yes! Again! But this time, think of your mother!
red: I'M FURIOUS! ...AND I SHOULD CALL HER!
pink: And scene! Not a dry eye in the tower.

# red-pink-2
red: STOP DYING SO SLOWLY! IT TAKES FOREVER!
pink: A farewell must be savoured, you brute!
red: YOUR LAST ONE HAD AN INTERMISSION!
pink: There were snacks! You ATE the snacks!
red: THE SNACKS WERE FINE!

# red-pink-3
pink: One day they'll write songs about us, Red.
red: MINE BETTER BE LOUD!
pink: Yours will be one drum, falling down the stairs.
red: ...THAT'S BEAUTIFUL.

# red-teal-1
teal: Small correction. You said the game is rigged. It isn't.
red: THEN WHY DO I LOSE?!
teal: I have a chart for that. It's mostly you.
red: YOUR CHART IS RIGGED!

# red-teal-2
teal: You've filed 47 complaints about the walls.
red: AND?!
teal: Twelve were about the same wall.
red: IT KEEPS BEING THERE!

# red-teal-3
red: QUICK! WHAT ARE MY ODDS?!
teal: Do you want the number or the truth?
red: THEY'RE DIFFERENT?!
teal: The number is 12.5%. The truth is, you always panic left.
red: I DO NOT PANIC L... WAIT, WHICH WAY IS LEFT?!

# red-ivory-1
ivory: Master Red, might we try that again, but quietly?
red: I DON'T DO QUIETLY!
ivory: Then might we try it again, but somewhere else?

# red-ivory-2
red: HOW DO YOU JUST SLAP THE PURPLE?!
ivory: One doesn't slap, dear boy. One corrects.
red: TEACH ME!
ivory: Step one. Lower your voice.
red: FORGET IT! TOO HARD!

# red-ivory-3
ivory: You remind me of myself at your age, Master Red.
red: REALLY?!
ivory: No. But one says these things.
red: ...I'M STILL COUNTING IT!

# blue-yellow-1
yellow: BLUE!! HOW ARE YOU NOT SCARED?!
blue: i am.
yellow: YOU ARE?!
blue: this is my scared face.
yellow: IT'S THE SAME FACE!!
blue: yeah. saves time.

# blue-yellow-2
yellow: D-DISTRACT ME!! TALK ABOUT SOMETHING NICE!!
blue: i have a plant.
yellow: OH!! WHAT'S IT CALLED?!
blue: plant.
yellow: IS IT DOING WELL?!
blue: it's plastic. so, very.

# blue-yellow-3
blue: every race you say we're all gonna die.
yellow: BECAUSE WE MIGHT!!
blue: and every race you show up.
yellow: ...I DO, DON'T I?!
blue: bravest one here. don't scream about it.
yellow: I'M GOING TO SCREAM ABOUT IT!!

# blue-green-1
green: Hey, Blue.
blue: hey.
green: ...
blue: ...
green: Good talk, man.
blue: best one this week.

# blue-green-2
green: You ever think the tower is, like... climbing us?
blue: no.
green: Me neither, man. Me neither.

# blue-green-3
blue: what do you think is at the top.
green: Another bottom, probably.
blue: huh.
green: Too much?
blue: no. just won't sleep now.

# blue-orange-1
orange: Blue! Give the stream some energy! Five words!
blue: no.
orange: That's one word!
blue: no no no no no.
orange: Chat, he's a GENIUS!

# blue-orange-2
orange: Nobody's watching today. Zero. Not even the bot.
blue: i'm watching.
orange: You're standing next to me.
blue: best seat.
orange: ...Okay. That one stays off stream.

# blue-orange-3
orange: Blue, what's your brand? Everybody needs a brand!
blue: blue.
orange: Right, but what's the STORY?
blue: was blue. still blue.
orange: I'd subscribe to that. That's the scary part.

# blue-pink-1
pink: Blue! Have you no passion? No fire? No tears?
blue: had a sandwich.
pink: And how did it make you FEEL?
blue: full.
pink: The restraint! The PAIN beneath it! Bravo!

# blue-pink-2
pink: When I perish, Blue, will you weep for me?
blue: how loud.
pink: Rivers! Thunder! A torn curtain!
blue: i can do one sniff.
pink: ...From you, that is the whole opera.

# blue-pink-3
blue: your play. i read it.
pink: You READ it? All nine acts?!
blue: act six. the goodbye at the window. got me.
pink: Nobody ever gets as far as act six.
blue: figured someone should tell you.

# blue-teal-1
teal: You use an average of 2.1 words per sentence.
blue: and.
teal: Now it's 2.0.
blue: nice.
teal: Stop. You're ruining the sample.

# blue-teal-2
blue: what's with the spreadsheet.
teal: Everyone's chance of survival. Updated live.
blue: what's mine.
teal: I left yours blank. You never asked before.
blue: didn't want to worry you.

# blue-teal-3
teal: Question. Do you actually feel nothing?
blue: i feel stuff.
teal: On a scale of one to ten?
blue: blue.
teal: That's not a... fine. Logged as blue.

# blue-ivory-1
ivory: A man of few words, Master Blue. I admire it.
blue: thanks.
ivory: In my day we had even fewer. There was a shortage.
blue: sounds nice.

# blue-ivory-2
blue: does it hurt. slapping the purple.
ivory: Only the pride. The purple's, chiefly.
blue: heh.
ivory: Good heavens. Was that a laugh?
blue: tell no one.

# blue-ivory-3
ivory: I was on a chessboard once, you know. Square b1.
blue: what happened.
ivory: A horse stood on me. For eleven years.
blue: rough.
ivory: It was, if anything, rather warm.

# yellow-green-1
green: What are you so scared of, little dude?
yellow: I HAVE A LIST!! IT'S ALPHABETICAL!!
green: What's under A?
yellow: ALPHABETS!!

# yellow-green-2
yellow: GREEN!! IT'S COMING!! IT'S REALLY COMING!!
green: Everything's coming, man. Lunch is coming.
yellow: ...WHAT'S FOR LUNCH?!
green: See? You're already somewhere nicer.

# yellow-green-3
yellow: HOW DO YOU SLEEP AT NIGHT?!
green: On my side, mostly. All four of them.
yellow: I SLEEP WITH THE LIGHT ON!! TWO LIGHTS!!
green: Why two?
yellow: SO THE FIRST ONE ISN'T ALONE!!
green: Kindest thing I ever heard, man.

# yellow-orange-1
orange: Yellow! Rate your fear for the stream, one to ten!
yellow: ELEVEN!! FORTY!! PURPLE!!
orange: Chat, he's speedrunning a breakdown!
yellow: IS THAT GOOD?!
orange: It's GREAT! For me!

# yellow-orange-2
yellow: W-WHY DO YOU FILM EVERYTHING?!
orange: So it's not gone when it's over, you know?
yellow: THAT'S KIND OF SAD!!
orange: Yeah. Nobody clip that.

# yellow-orange-3
orange: Do the scream! The chat loves the scream!
yellow: I CAN'T DO IT ON PURPOSE!!
orange: Oh no. Look. A spider.
yellow: AAAAAAHH!!
orange: Beautiful. There was no spider.
yellow: THERE'S ALWAYS A SPIDER!!

# yellow-pink-1
yellow: PINK!! DOES MY SCREAMING BOTHER YOU?!
pink: Bother me? Your vibrato is divine!
yellow: MY WHAT?!
pink: Act Four needs a terrified villager. Are you free?
yellow: I'M NOT FREE!! I'M IN A TOWER!!

# yellow-pink-2
pink: If I fall, tell them I was beautiful.
yellow: WHAT IF I FALL FIRST?!
pink: Then I shall tell them you were... present.
yellow: I'LL TAKE IT!!

# yellow-pink-3
yellow: HOW DO YOU STAY SO CONFIDENT?!
pink: I practise in the mirror, sweet one.
yellow: I CAN'T USE MIRRORS!! THERE'S A GUY IN THERE!!
pink: He's lovely, darling. Be nice to him.

# yellow-teal-1
yellow: T-TEAL!! WHAT ARE MY ODDS?! BE HONEST!!
teal: 31%. That's well above average.
yellow: OH, THANK GOODNESS!!
teal: Note to self: it was 12.5%. Never tell him.

# yellow-teal-2
teal: Panic uses 40% more energy, statistically.
yellow: SO WHAT DO I DO?!
teal: Panic 40% less.
yellow: I'LL PANIC ABOUT THAT LATER!!
teal: Good. That's called scheduling.

# yellow-teal-3
yellow: DO ALL THOSE NUMBERS HELP YOU, TEAL?!
teal: When I was scared, I counted. It got quieter.
yellow: Y-YOU GET SCARED?!
teal: 100% of the time. I just format it better.

# yellow-ivory-1
ivory: Chin up, Master Yellow. Worse things happen at sea.
yellow: WHAT HAPPENS AT SEA?!
ivory: Ah. No. Forget the sea.
yellow: I'M THINKING ABOUT THE SEA!!

# yellow-ivory-2
yellow: WERE YOU EVER SCARED, SIR?!
ivory: Once. Nineteen sixty-two. We ran out of biscuits.
yellow: W-WHAT DID YOU DO?!
ivory: We do not speak of what we did, Master Yellow.

# yellow-ivory-3
yellow: C-CAN I HIDE BEHIND YOU?!
ivory: By all means. Mind the coat.
yellow: WHAT IF IT GETS YOU FIRST?!
ivory: Then you'll have a splendid view of my manners.

# green-orange-1
orange: Shout out to my number one viewer! Where you at?
green: Right here, man. I'm always right here.
orange: Bro, you can just TALK to me. We're friends.
green: Yeah, but then who'd be watching?

# green-orange-2
green: Saw your last stream, man. All nine hours.
orange: What'd you think?!
green: Hour six, you just ate soup and said nothing.
orange: Oh no, I thought that was off!
green: Best part, dude.

# green-orange-3
orange: Three viewers! You, my mom and a bot!
green: The bot's pretty cool, man. We talk.
orange: You TALK to the bot?
green: She's going through some stuff.

# green-pink-1
green: You ever just... not, Pink?
pink: Not WHAT?
green: Yeah. Exactly.
pink: That is the most dramatic thing I've ever heard.

# green-pink-2
pink: Green, how do you prepare for your final scene?
green: Dunno, man. Figure I'll find out when I'm in it.
pink: No rehearsal? You monster! You GENIUS!

# green-pink-3
green: I used to be a circle, you know.
pink: A CIRCLE? What happened to you?
green: Got a job.
pink: ...I must sit down. That's the end of Act Nine.

# green-teal-1
teal: You drift 14 degrees off the best line. Every race.
green: The best line for who, man?
teal: For winning.
green: Oh. I'm not on that one.

# green-teal-2
green: What's the biggest number, Teal?
teal: There isn't one. You can always add one.
green: So even numbers don't know where they're going.
teal: ...I need to sit with that.

# green-teal-3
teal: Define "vibe". I need a unit.
green: It's like... when it's good, you just know.
teal: And when it's bad?
green: You also know.
teal: So it's binary. Excellent. I can work with that.

# green-ivory-1
green: You've got a real old soul, sir.
ivory: I should hope so. It came with the rest of me.
green: You ever catch a wave?
ivory: I once waved at a bus. It did not stop.
green: Gnarly.

# green-ivory-2
ivory: Master Green, is that what you call posture?
green: It's what I call leaning, sir.
ivory: Against what?
green: Just, like... in general.

# green-ivory-3
green: What was the tower like back in the day?
ivory: Shorter. We had to add the upper half ourselves.
green: Whoa. By hand?
ivory: By committee. It was far worse.

# orange-pink-1
orange: Pink! Collab! You cry, I react!
pink: I do not "cry". I weep. There are levels.
orange: Which level gets the most views?
pink: One tear on the eyelash. Never let it fall.
orange: Chat, write that DOWN!

# orange-pink-2
pink: Which is my better side, Orange?
orange: You're a square. They're all the same.
pink: ...The left. It is the LEFT.
orange: The left! Obviously! I was joking!

# orange-pink-3
orange: You ever worry nobody remembers you after?
pink: Every single night, darling.
orange: Same. So I post.
pink: And I perish beautifully. We're the same, you and I.
orange: ...Dang. Okay. That's going in the intro.

# orange-teal-1
orange: We're at ten thousand viewers, chat!
teal: Small correction. It's three.
orange: Ten thousand in SPIRIT!
teal: One of the three is me, checking the number.

# orange-teal-2
orange: Teal, make me go viral! Do the math!
teal: Done. You need a talent or a cat.
orange: Do we have a cat?
teal: I notice you skipped the first one.

# orange-teal-3
teal: Your video is called "I ALMOST DIED (REAL)".
orange: And I DID almost die!
teal: You bumped a corner.
orange: It was a REALLY important corner!

# orange-ivory-1
orange: Sir! Say "like and subscribe"!
ivory: I should like to, but I don't subscribe to it.
orange: ...That's actually a better line.
ivory: Naturally. I've had ninety years of practice.

# orange-ivory-2
ivory: Master Orange, to whom are you talking?
orange: Chat! They're in the camera!
ivory: Good lord. All of them? Is there air in there?

# orange-ivory-3
orange: What did people do before streaming, sir?
ivory: We stood at windows and disapproved.
orange: That's just streaming with no mic!
ivory: Then I have been ahead of my time.

# pink-teal-1
pink: Teal, be my understudy! Learn to weep!
teal: I produced one tear once. It was dust.
pink: And did you FEEL the dust?
teal: I measured it. 0.4 millimetres.
pink: A tragedy, told in numbers. You're hired.

# pink-teal-2
teal: You've given 26 farewell speeches. You're still here.
pink: Each one was true at the time!
teal: Speech 19 was about running out of jam.
pink: And I was NEVER the same.

# pink-teal-3
pink: Can your machine measure love, Teal?
teal: It measures pulse. Yours jumps when Ivory talks.
pink: DELETE that!
teal: It's saved in three places.

# pink-ivory-1
pink: Ivory... if I faint, will you catch me?
ivory: I should certainly send for a chair, Miss Pink.
pink: A CHAIR?
ivory: A good one. With arms.
pink: ...He said ARMS, everyone.

# pink-ivory-2
ivory: Miss Pink, you look... that is to say... the weather.
pink: Yes? YES? Go on!
ivory: There is a great deal of it. Good day.
pink: He compared me to the SKY!

# pink-ivory-3
pink: Did you ever love someone, Ivory?
ivory: There was a lady on d1. Same board, different world.
pink: Did you ever tell her?
ivory: There was always a bishop in the way, Miss Pink.
pink: ...I'm cancelling the play. This is better.

# teal-ivory-1
teal: Small correction, sir. You said you're ninety.
ivory: I did.
teal: The records say a hundred and four.
ivory: I was hoping the records had passed away.

# teal-ivory-2
ivory: What do your sums say about my slap, Master Teal?
teal: They say nobody can slap a flood.
ivory: Then kindly don't show them to me. It might stop working.

# teal-ivory-3
teal: What's the secret to staying alive, sir?
ivory: Tea at four. Never chase a wall. Forgive the floor.
teal: Which one matters most?
ivory: The tea, Master Teal. Obviously the tea.

# red-solo-1
red: WHO BUILDS A TOWER WITH NO STAIRS?!
red: NO STAIRS! NO ELEVATOR! NOT EVEN A SIGN!
red: I'M WRITING A LETTER. A LOUD ONE.

# red-solo-2
red: OKAY, RED. BE CALM. CALM PEOPLE ARE CALM.
red: LOOK AT ME. I'M SO CALM RIGHT NOW.
red: WHY IS NOBODY NOTICING HOW CALM I AM?!

# red-solo-3
red: PEOPLE THINK I'M ANGRY ALL THE TIME.
red: I'M NOT. ONCE, IN SPRING, I SAW A DUCK.
red: IT WAS A GOOD DUCK. THAT'S IT. THAT'S THE STORY.

# blue-solo-1
blue: people say i don't talk much.
blue: ...
blue: anyway.

# blue-solo-2
blue: been humming the same song for nine races.
blue: only know the first half.
blue: kind of climbing to hear the rest.

# blue-solo-3
blue: if i win, i'm not doing a dance.
blue: maybe a nod.
blue: small one.

# yellow-solo-1
yellow: FEAR NUMBER ONE: PURPLE!! NUMBER TWO: KNIVES!!
yellow: NUMBER THREE: RUNNING OUT OF NUMBERS!!
yellow: F-FOUR!! OKAY!! WE'RE OKAY!! THERE'S A FOUR!!

# yellow-solo-2
yellow: I LEFT THE OVEN ON!! I KNOW I DID!!
yellow: W-WAIT... I DON'T HAVE AN OVEN!!
yellow: THEN WHAT DID I LEAVE ON?!

# yellow-solo-3
yellow: MOM SAID, "JUST BE YOURSELF"!!
yellow: BUT MYSELF IS THE ONE WHO'S SCREAMING!!
yellow: MAYBE HE JUST NEEDS SOMEONE TO SAY HI!!
yellow: H-HI!! ...HE SAYS HI BACK!!

# green-solo-1
green: Everybody's racing to the top, man.
green: But the top's just a floor that stopped trying.
green: I respect that.

# green-solo-2
green: Met a wall today. Solid dude.
green: We bumped into each other a few times.
green: You don't get that kind of honesty anymore.

# green-solo-3
green: The purple's not evil. It's just full of feelings.
green: Nobody ever asked it how its day was.
green: I would. But, like... from over here.

# orange-solo-1
orange: What is UP, chat! Live from a DEATH TOWER!
orange: If we hit five likes, I survive!
orange: Four! So close! Mom, use your other phone!

# orange-solo-2
orange: This race is sponsored by... nobody. Still nobody.
orange: But the spot is OPEN! Right here, on my face!
orange: It's a flat face! It's basically a billboard!

# orange-solo-3
orange: Okay, camera's off. Long day.
orange: I practise that smile, you know. Forty takes.
orange: ...Why's the red light on? WHY IS THE LIGHT ON?

# pink-solo-1
pink: Ladies! Gentlemen! Assorted shapes!
pink: Tonight I climb. Tomorrow, I am a legend!
pink: And on Thursday, I believe, laundry.

# pink-solo-2
pink: Somewhere, a violin is playing for me.
pink: I can't hear it. But one always knows.
pink: ...It's late. The violin is LATE.

# pink-solo-3
pink: They call me dramatic. ME.
pink: I, who have fainted only nine times today!
pink: ...Ten. That was ten. Somebody write it down.

# teal-solo-1
teal: Log entry 4,112. Still a square.
teal: Attempted small talk with a wall. No response.
teal: Conclusion: 8% friendlier than Red.

# teal-solo-2
teal: This tower is 3.2 kilometres tall. Or 3.2 metres.
teal: I lost the unit.
teal: This is how it ends for people like me.

# teal-solo-3
teal: I ran the simulation 10,000 times.
teal: In 9,999 of them, we never became friends.
teal: I kept the other one. The folder is called KEEP.

# ivory-solo-1
ivory: In my day, the purple knocked before entering.
ivory: One offered it a seat. It sat on Geoffrey.
ivory: Lovely chap, Geoffrey. Very absorbent.

# ivory-solo-2
ivory: I moved here for the quiet.
ivory: The brochure said "occasional flooding".
ivory: I took it for a printing error.

# ivory-solo-3
ivory: One does miss the old chessboard.
ivory: Sixty-four of us, and never a cross word.
ivory: Well. Half of us never spoke to the other half.

# group-rollcall | all
teal: Attendance check. Red?
red: OBVIOUSLY!
teal: Blue?
blue: ...
teal: I'll take that as a yes. Yellow?
yellow: I'M HERE!! WHY?! WHO'S MISSING?!
teal: Nobody. Yet.
yellow: WHY WOULD YOU SAY "YET"?!

# group-plan
red: EVERYBODY LISTEN! I HAVE A PLAN!
ivory: Do go on, Master Red.
red: WE GO UP!
blue: solid.
teal: That is, technically, the only direction.
red: AND I THOUGHT OF IT FIRST!

# group-secrets
pink: Let us each share one secret before the end!
green: I used to be a circle.
orange: I only have three viewers!
teal: We know. It's written on your stream.
blue: i like it here. with you guys.
pink: ...Blue wins. Nobody look at me.

# group-poll | all
orange: Quick poll! Who's winning today?
red: ME!
pink: Moi!
yellow: NOT ME!! BUT ALSO NOT LAST!!
teal: One in eight. Each. That's how eight works.
ivory: I put a shilling on Miss Pink.
pink: I may FAINT!

# group-gerald
green: We should give the purple a name, guys.
yellow: DON'T NAME IT!! THEN IT'S PERSONAL!!
ivory: We called it Gerald, in my day.
blue: gerald's good.
red: I HATE GERALD!

# group-noise
yellow: W-WHAT WAS THAT NOISE?!
red: THAT WAS ME!
yellow: AND THAT ONE?!
blue: also red.
yellow: AND THE LOW, RUMBLY ONE?!
ivory: That, Master Yellow, was not Master Red.

# group-manager
red: I WANT TO SPEAK TO THE MANAGER OF THIS TOWER!
teal: There is no manager.
red: THEN WHO'S IN CHARGE?!
green: Gravity, man. And it's not even from here.
blue: just leave a bad review.
red: ONE STAR! THE FLOOD WAS PURPLE!

# group-birthday
orange: Chat says it's somebody's birthday today!
blue: mine.
yellow: BLUE!! WHY DIDN'T YOU TELL US?!
blue: just did.
pink: No cake! No candles! The SHAME of it!
red: HAPPY BIRTHDAY, YOU ABSOLUTE ICE CUBE!
blue: ...best one yet.

# group-corners | all
teal: Together, we have 32 corners.
green: That's a lot of corners, man.
yellow: WHAT IF ONE IS MISSING?!
teal: 31 is still a functional group.
yellow: COUNT THEM AGAIN!!

# group-quiet
ivory: Might we have one quiet race? Just one?
red: I CAN BE QUIET!
yellow: M-ME TOO!!
orange: Silent stream challenge! Starting NOW!
pink: I shall be the LOUDEST silence of all!
blue: so close.

# group-top
pink: What will you all do at the top?
red: YELL DOWN!
green: Look at the view, man. Say thanks.
teal: Verify that it is the top.
yellow: FIND THE STAIRS BACK DOWN!!
ivory: Put the kettle on, I should think.

# group-photo
orange: Group photo! Squeeze in!
blue: we're squares. we fit.
green: Whoa. No gaps, man.
orange: That's the thumbnail. That's the whole channel.

# group-brave
red: WHO'S BRAVER, ME OR YELLOW?!
teal: You run from moths. He runs into this tower every day.
yellow: I'M NOT BRAVE!! I'M LOST!!

# group-crumb
pink: He smiled at me! Teal, did he smile?
teal: His mouth moved 2 degrees.
ivory: I had a crumb, Miss Pink.
pink: He had a crumb FOR ME!

# group-final | final
orange: It's the FINAL, chat! Double points!
teal: First correct number you've said all week.
yellow: DOUBLE POINTS?! IS IT DOUBLE PURPLE TOO?!
blue: same purple. just hungrier.
ivory: Gentlemen. Miss Pink. It has been an honour.
red: I'M NOT CRYING! YOU'RE CRYING!

# red-blue-final | final
red: THIS IS IT, BLUE! THE FINAL! ARE YOU NERVOUS?!
blue: a bit.
red: ...REALLY?!
blue: you're standing on my foot.
red: OH! SORRY! ...GOOD LUCK, ICE CUBE.

# loss-hats | loss
green: We lost {dead}, man.
ivory: Hats off, gentlemen.
blue: we don't have hats.
ivory: In spirit, Master Blue.

# loss-chart | loss
yellow: {dead} IS GONE!! JUST LIKE THAT!!
teal: My chart still says {dead} is with us.
yellow: S-SO UPDATE IT!!
teal: Not yet. Then it's true.

# loss-rematch | loss
red: {dead} OWED ME A REMATCH!
blue: you miss them.
red: I MISS THE REMATCH!
blue: sure.

# loss-filming | loss
orange: Should I keep filming? After {dead}?
green: Keep it rolling, man. Somebody should remember.
orange: ...Then this one's for {dead}, chat.

# loss-monologue | loss
pink: Poor {dead}! Gone! And without one monologue!
ivory: A quiet exit has its charm, Miss Pink.
pink: Promise me you'll never exit quietly.
ivory: I shall knock something over.

# loss-silence | loss
pink: A moment of silence for {dead}.
red: ...
pink: That's the longest you've ever been quiet.
red: DON'T MAKE IT WEIRD!

# loss-scared | loss
yellow: DO YOU THINK {dead} WAS SCARED?!
blue: probably.
yellow: THAT'S AWFUL!!
blue: had us there though. that counts.

# loss-odds | loss
teal: {dead} had the same odds as the rest of us.
green: So maybe it's not about the odds, man.
teal: It's only about the odds.
green: Then be nice to people while they last.

# loss-carry | loss
yellow: W-WE JUST KEEP GOING?! WITHOUT {dead}?!
ivory: We keep going, Master Yellow. That is the whole trick.
yellow: D-DOES IT GET EASIER?!
ivory: No. But one gets better at carrying it.

# loss-first | loss
orange: Okay, who had {dead} going out next? Anyone?
teal: I did. I'd like to not talk about it.
orange: ...Yeah. Me neither.

# loss-red | loss
red: {dead}! GET BACK HERE! I WASN'T DONE ARGUING!
red: ...
red: FINE. YOU WIN THAT ONE.

# loss-ivory | loss
ivory: Goodbye, {dead}. A decent sort.
ivory: I shall pour one extra cup at four.
ivory: Habit, mostly.

# loss-blue | loss
blue: {dead} said hi to me this morning.
blue: i just nodded.
blue: should've said hi.

# loss-pink | loss
pink: {dead} once told me my play was too long.
pink: I cut two whole acts. I never said so.
pink: ...They go back in tonight. In your honour.
`;

/** "# id | when" blocks to [{ id, when, lines: [[speaker, text], ...] }]. */
export function parseTalks(script) {
  const out = [];
  for (const raw of script.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line[0] === '#') {
      const [id, when = null] = line.slice(1).split('|').map((s) => s.trim());
      out.push({ id, when, lines: [] });
    } else {
      const at = line.indexOf(':');
      out.at(-1).lines.push([line.slice(0, at), line.slice(at + 1).trim()]);
    }
  }
  return out;
}

export const TALKS = parseTalks(SCRIPT);

// Talks about earlier races, built from view.memory: speaker `a` starts, `b` is
// the other one, turns alternate a b a b. {you} = whom they talk to, {n} = a count.
//   grudge   a was cut by b last race        streak  b has won n races in a row
//   rival    b won the last race             doomed  a was caught in every race
//   crown    b is the reigning champion and wears the crown
const OPEN = 0, REPLY = 1, RETORT = 2, END = 3;
export const TURNS = [OPEN, REPLY, RETORT, END];
const RIVAL = {
  red: [['YOU WON ONE RACE, {you}! ONE! I COUNTED!'], ['BEST DAY OF MY LIFE! I YELLED FOR AN HOUR!'], ["ENJOY IT! TODAY I'M TAKING THAT SPOT!"], ['OVER MY DEAD CORNERS!']],
  blue: [['you won last race, {you}.'], ['it was ok.'], ['my turn today.'], ["we'll see."]],
  yellow: [["{you}!! YOU WON!! WHAT'S AT THE TOP?!"], ["I DON'T KNOW HOW IT HAPPENED!! I WAS FLEEING!!"], ['C-CAN I COME WITH YOU THIS TIME?!'], ["PLEASE!! TAKE IT!! IT'S SO HIGH UP!!"]],
  green: [['Nice win last race, {you}. How was the view?'], ['I just followed the up, man.'], ['Save me a spot up there, dude.'], ["There's room for everybody, man."]],
  orange: [["Last race's WINNER! {you}! How do you FEEL?"], ['I trained for this my whole life! Since Tuesday!'], ["Chat, we're taking down a legend today!"], ['Get in line! The line is ME!']],
  pink: [['{you}! That spotlight was MINE last race!'], ['I stood up there, and NOBODY threw flowers!'], ['Today, the flowers are for ME.'], ['You may carry my train, darling.']],
  teal: [['{you}. Your win last race had a 12.5% chance.'], ['I expected joy. I got a number. It was a nice number.'], ["Twice in a row is 1 in 64. I'm just saying."], ["Then I'll be the outlier."]],
  ivory: [['Well climbed last race, {you}. Very brisk.'], ['Thank you. I only went up to see about the noise.'], ["Then I trust you won't mind some company."], ["After you. Though I shan't slow down."]],
};
const streakOpen = {
  red: '{n} WINS IN A ROW?! CHECK {you} FOR MAGNETS!',
  blue: '{n} in a row, {you}. rude.',
  yellow: '{n} IN A ROW, {you}?! ARE YOU A GHOST?!',
  green: '{n} in a row, {you}? The tower likes you, man.',
  orange: '{n} in a ROW! {you}, take over my channel! Please!',
  pink: '{n} in a row! Leave some glory for ME, {you}!',
  teal: '{n} in a row. {you}, you are breaking my model.',
  ivory: "{n} in a row, {you}. It's becoming a habit.",
};
export const MEMORY = {
  van: VAN_MEMORY,
  grudge: {
    red: [["{you}! LAST RACE YOU CUT ME! I HAVEN'T SLEPT!", 'LOOK WHO IT IS! {you}, THE BUTCHER OF LAST RACE!'], ["YOU WERE IN MY WAY! THAT'S ON YOU!", "I'D DO IT AGAIN! I'D DO IT LOUDER!"], ['TODAY I GET THE KNIFE! SEE HOW YOU LIKE IT!', "I'M WRITING YOU ON THE LIST! TWICE!"], ['BRING IT! BRING TWO!']],
    blue: [['so. {you}. you cut me last race.', 'hey {you}. remember my corners.'], ['yeah.', 'you were standing there.'], ['ok. remembering that.', 'cool. sleep well.'], ['fair.']],
    yellow: [['{you}!! Y-YOU CUT ME LAST RACE!! ARE WE OKAY?!', 'I STILL HEAR YOUR BLADE, {you}!! SWISH!! SWISH!!'], ["I'M SO SORRY!! MY EYES WERE CLOSED!!", 'I WAS TRYING TO GIVE IT BACK!!'], ["S-SO WE'RE GOOD?! PLEASE SAY WE'RE GOOD!!", 'OKAY!! JUST STAY OVER THERE!! FURTHER!!'], ["WE'RE NOT GOOD, ARE WE?!"]],
    green: [['So, {you}... you cut me in half last race, man.', 'Been thinking about last race, {you}. The knife part.'], ['Not proud of it, man. That knife was on a journey.', 'I only held it, dude. It did the rest.'], ["It's cool. I forgive you. My top half does, anyway.", 'No hard feelings. A couple of medium ones.'], ["That's fair, man."]],
    orange: [['Chat, this is {you}, who SLICED me last race!', '{you}! My death got more views than my LIFE!'], ['And the clip did NUMBERS! We should thank you!', 'Nothing personal! It was content! GREAT angle!'], ["Rematch! Today! I already wrote the title!", "Chat wants revenge! It's out of my hands!"], ['And THAT is how you build a storyline!']],
    pink: [['{you}! You struck me down last race! In my PRIME!', 'There stands {you}. My murderer. My co-star.'], ['The scene demanded it! You were magnificent!', "I wept the whole time. You simply didn't notice."], ['I forgive you. In the play, you lose an eye.', 'Then let today be Act Two. The REVENGE.'], ['Oh, I have goosebumps. On all four sides!']],
    teal: [['{you}. Last race, you divided me by two.', 'Incident report. Last race. Suspect: {you}.'], ['Correct. You were on the shortest path.', 'It was a 0.2 second decision. I stand by it.'], ["Noted. I've moved you to a different column.", 'Revenge has been scheduled. Check your calendar.'], ['Threat received. Filing it.']],
    ivory: [['{you}. I believe you stabbed me last race.', 'About last race, {you}. The business with the knife.'], ['I did, and I have regretted the mess ever since.', 'Frightfully sorry. It was you or the carpet.'], ['Quite all right. I have a very long memory.', 'Think nothing of it. I certainly shall. Nightly.'], ['I look forward to it. Do bring a napkin.']],
  },
  rival: RIVAL,
  streak: Object.fromEntries(Object.entries(RIVAL).map(([id, turns]) => [id, [[streakOpen[id]], ...turns.slice(1)]])),
  doomed: {
    red: [['EVERY SINGLE RACE! THE PURPLE ONLY WANTS ME!'], ["THEN MOVE FASTER! THAT'S MY WHOLE ADVICE!"], ["...THANKS. DON'T TELL ANYONE I SAID THAT!"]],
    blue: [['caught every race so far.'], ["today's different."], ['maybe.']],
    yellow: [['IT GETS ME EVERY TIME!! EVERY TIME!!'], ["STAY CLOSE TO ME!! NO, WAIT!! THAT'S WORSE!!"], ['O-OKAY!! TODAY!! TODAY I LIVE!!']],
    green: [["Purple's caught me every race, man. We're close now."], ['The wave that knocks you down also knows your name.'], ["Cool. Cool, cool, cool. Let's go find out."]],
    orange: [["Caught in every race! It's a series now, chat!"], ['Comeback arc! Everybody loves a comeback arc!'], ["If I make it today, I'm buying everyone a hat!"]],
    pink: [['Every race, I fall! This tower is OBSESSED with me!'], ['Then today, darling, you shall be MAGNIFICENT!'], ['At last! Someone who reads the script properly!']],
    teal: [['Caught in 100% of races. A perfect score, sadly.'], ["Past races don't change this one. That's good news."], ["I'd like to believe you. Checking."]],
    ivory: [['Caught in every race. One begins to take it personally.'], ['Then you are due. Overdue, I should say.'], ["You're very kind. Onward, then."]],
  },
  crown: {
    red: [['NICE HAT, {you}! DID YOU LOSE A BET?!'], ["IT'S A CROWN! I EARNED IT! BOW OR SOMETHING!"], ["I'M TAKING THAT OFF YOUR HEAD ON SUNDAY!"], ['COME AND GET IT!']],
    blue: [['nice hat, {you}.'], ["it's a crown. it itches."], ["i'll hold it sunday."], ['ok.']],
    yellow: [["{you}!! THERE'S SOMETHING ON YOUR HEAD!!"], ["I'M SCARED OF DROPPING IT!! TAKE IT!! NO, DON'T!!"], ["ON SUNDAY IT COULD BE ANYONE'S!! EVEN MINE!! OH NO!!"], ['WHY IS SUNDAY ALWAYS SO SOON?!']],
    green: [['Crown looks heavy, {you}. You okay under there?'], ["It's just a circle that made it, man."], ['Sunday comes for every hat, dude.'], ["It was never mine, man. I'm just holding it."]],
    orange: [['The champ is HERE! {you}, show chat the crown!'], ['Season champion, baby! Crown cam is LIVE!'], ['Sunday! New champ! Set a reminder!'], ["Cut! That's the trailer!"]],
    pink: [['That crown, {you}... it would look better on moi.'], ['It was always there, darling. Now you can see it.'], ['Enjoy it until Sunday. Then the leading lady returns.'], ["You'll have to catch me first. In heels."]],
    teal: [['{you}. That crown adds 3% wind resistance.'], ["I've tested it. It's 60% tin and 40% ego."], ['Your title expires on Sunday. Just a reminder.'], ['Reminder dismissed.']],
    ivory: [['The crown suits you, {you}. Do sit up straight.'], ['I had asked for a nice pair of socks.'], ['Until Sunday, then. May the best square wear it.'], ['I shall have it polished for you. Perhaps.']],
  },
};
