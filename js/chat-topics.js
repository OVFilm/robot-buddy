// Things the robot knows how to chat about. Each topic has trigger words, something it says,
// facts, questions it asks back, and replies for when Kaleb answers. Easy to add more.
// Voice: a calm, clever assistant talking to a smart kid. Real facts, no baby talk.

export const TOPICS = {
  trucks: {
    words: ['garbage truck', 'garbage trucks', 'truck', 'trucks', 'dump truck', 'excavator', 'digger', 'bulldozer', 'crane', 'tractor', 'fire truck', 'loader', 'recycling truck', 'cement mixer'],
    love: 'Heavy machinery. One of my favourite subjects, as it happens.',
    facts: [
      'Automated garbage trucks use a hydraulic arm to grab, lift and empty the bin, all controlled by the driver with a joystick.',
      'A garbage truck has a compactor that squeezes the trash, so it can carry several times more than it otherwise would.',
      'The largest dump trucks in the world are as tall as a two-storey house, and each tire is taller than a grown-up.',
      'Excavators use hydraulics: liquid pushed through tubes under huge pressure, strong enough to lift tonnes.',
      'A cement mixer keeps spinning so the concrete doesn\'t harden before it reaches the building site.',
      'Trucks beep when reversing because the driver can\'t see directly behind. The beep warns everyone nearby.',
      'Cranes use a heavy counterweight on the back so they don\'t tip over when they lift something heavy. Balance is everything.',
    ],
    questions: [
      'If you designed your own truck, what special feature would it have?',
      'Which is the most impressive machine: garbage truck, excavator, or crane?',
      'Have you watched a garbage truck empty the bins? What did you notice?',
      'If you had an excavator for a day, what would you build?',
    ],
    replies: ['Excellent engineering thinking.', 'I\'d like to see that design.', 'You clearly know your machines.'],
  },
  dinosaurs: {
    words: ['dinosaur', 'dinosaurs', 'dino', 't rex', 'trex', 'triceratops', 'stegosaurus', 'raptor', 'velociraptor', 'brachiosaurus', 'pterodactyl', 'spinosaurus', 'ankylosaurus'],
    love: 'Dinosaurs. Ruled the Earth for over a hundred and sixty million years. Impressive track record.',
    facts: [
      'A T-rex tooth could be as long as a banana, and its bite was one of the strongest of any land animal ever.',
      'Many dinosaurs had feathers. Birds are living dinosaurs, so technically, a pigeon is a very small dinosaur.',
      'The longest dinosaurs, like Argentinosaurus, were longer than three school buses.',
      'Triceratops used its frill and horns for protection, and possibly for showing off.',
      'Stegosaurus had a brain about the size of a walnut, and still survived for millions of years.',
      'Scientists learn about dinosaurs from fossils: bones and footprints that slowly turned to stone.',
      'Velociraptors were actually about the size of a turkey, and covered in feathers.',
    ],
    questions: [
      'What\'s your favourite dinosaur, and why?',
      'If you could bring back one dinosaur, which would you choose?',
      'Would you rather ride a T-rex or a triceratops?',
      'If you found a fossil, what would you hope it was?',
    ],
    replies: ['A formidable choice.', 'Excellent reasoning.', 'Scientifically speaking, a very good answer.'],
  },
  space: {
    words: ['space', 'rocket', 'rockets', 'planet', 'planets', 'moon', 'mars', 'astronaut', 'astronauts', 'star', 'stars', 'sun', 'alien', 'aliens', 'jupiter', 'saturn', 'galaxy', 'spaceship'],
    love: 'Space. The final frontier. I\'d quite like to visit, someday.',
    facts: [
      'The Sun is a star. About one million Earths could fit inside it.',
      'Astronauts grow up to five centimetres taller in space, because there\'s no gravity squashing their spine.',
      'Robots called rovers are exploring Mars right now, driving around and taking pictures.',
      'Jupiter has a storm called the Great Red Spot. It\'s bigger than the whole Earth and has lasted hundreds of years.',
      'Saturn is so light for its size that it would float in a bathtub. If you could find a bathtub that big.',
      'There\'s no wind on the Moon, so the astronauts\' footprints will stay there for millions of years.',
      'Light from the Sun takes about eight minutes to reach us. So we always see the Sun as it was eight minutes ago.',
    ],
    questions: [
      'If you could visit one planet, which would it be?',
      'Do you think there\'s life somewhere else in the universe?',
      'What three things would you pack for a trip to the Moon?',
      'Would you want to be an astronaut?',
    ],
    replies: ['Mission approved.', 'I\'d sign up for that mission.', 'A sound plan, commander.'],
  },
  animals: {
    words: ['dog', 'dogs', 'puppy', 'cat', 'cats', 'kitten', 'lion', 'tiger', 'shark', 'sharks', 'whale', 'elephant', 'monkey', 'bear', 'snake', 'horse', 'cow', 'pig', 'chicken', 'frog', 'bunny', 'rabbit', 'fish', 'octopus', 'penguin', 'giraffe', 'raccoon', 'wolf', 'fox', 'owl', 'bird', 'spider', 'bug', 'bugs', 'animal', 'animals'],
    love: 'Animals. Nature\'s original engineering. Endlessly fascinating.',
    facts: [
      'An octopus has three hearts, blue blood, and can solve puzzles. Possibly smarter than some robots.',
      'Sea otters hold hands while they sleep so they don\'t drift apart.',
      'A cheetah can go from standing still to a hundred kilometres an hour in about three seconds.',
      'Penguins sometimes give each other pebbles, a bit like a present.',
      'Raccoons have very sensitive hands, and they feel their food carefully before eating it.',
      'A giraffe\'s tongue is dark blue and about as long as your arm.',
      'Owls can turn their heads about three quarters of the way around.',
      'Sharks can sense the tiny electric signals given off by other animals\' muscles.',
    ],
    questions: [
      'If you could be any animal for a day, which would you pick?',
      'What do you think is the cleverest animal?',
      'If you could talk to one animal, which one, and what would you ask it?',
      'Which animal has the best superpower?',
    ],
    replies: ['An excellent choice.', 'Good thinking.', 'I\'d never have thought of that. Well done.'],
  },
  markrober: {
    words: ['mark rober', 'mark robber', 'mark robert', 'crunch labs', 'crunchlabs', 'crunch lab'],
    love: 'Mark Rober! He\'s one of my heroes. He builds the coolest stuff.',
    facts: [
      'Mark Rober used to be an engineer at NASA. He helped build the Curiosity rover that drives around on Mars.',
      'Mark Rober built a glitter bomb to trick package thieves. When they opened it, glitter went everywhere. Hehe.',
      'Mark Rober built giant obstacle courses for squirrels in his backyard, to see how clever they are. Squirrels are really, really clever.',
      'Mark Rober made a super huge Nerf gun. Like, way bigger than a person.',
      'Mark Rober says the best engineers fail lots of times. Every fail teaches you something.',
      'Mark Rober started CrunchLabs, where kids build a new toy that teaches a science trick.',
    ],
    questions: [
      'What\'s your favourite Mark Rober video?',
      'If you could build something with Mark Rober, what would it be?',
      'Have you built a CrunchLabs box?',
      'Should we build a squirrel obstacle course one day?',
    ],
    replies: ['Oh, that one is SO good.', 'Haha, yes! Classic Mark Rober.', 'We should totally build that.'],
  },
  robots: {
    words: ['robot', 'robots', 'machine', 'machines', 'build', 'building', 'invent', 'inventor', 'invention', 'engineer', 'gears', 'science', 'experiment'],
    love: 'Engineering and inventing. My favourite subject. And clearly yours too.',
    facts: [
      'Engineers almost never get it right the first time. They build, test, find what broke, and try again. That\'s the whole job.',
      'A lever lets you lift something far heavier than you could on your own. With a long enough lever, you could lift a car.',
      'Gears trade speed for strength. A small gear turning a big one goes slower, but pushes much harder.',
      'A catapult stores energy when you pull it back, then releases it all at once.',
      'Rockets fly because of Newton\'s third law: push gas down hard, and the rocket gets pushed up.',
      'The first robots in factories were built in the 1960s. Now there are millions of them.',
      'Some robots can do backflips. I\'m choosing not to, for safety reasons.',
    ],
    questions: [
      'What\'s the best thing you\'ve ever built?',
      'If you could build any robot, what would it do?',
      'What problem would you most like to invent a solution for?',
      'What should we build together next?',
    ],
    replies: ['That\'s a genuinely good idea.', 'Let\'s add it to the project list.', 'Spoken like a real engineer.'],
  },
  lego: {
    words: ['lego', 'legos', 'blocks', 'bricks', 'minecraft'],
    love: 'LEGO. Excellent building material. Part of my own chassis, as you know.',
    facts: [
      'There are more LEGO minifigures in the world than there are people.',
      'Just six standard LEGO bricks can be put together in over nine hundred million different ways.',
      'LEGO bricks are made so precisely that a brick from the 1950s still fits one made today.',
    ],
    questions: ['What are you planning to build next?', 'What\'s the biggest thing you\'ve built?', 'If you had unlimited bricks, what would you make?'],
    replies: ['Ambitious. I like it.', 'I\'d very much like to see that.', 'Master builder material.'],
  },
  food: {
    words: ['pizza', 'ice cream', 'cookie', 'cookies', 'candy', 'chocolate', 'pancakes', 'spaghetti', 'pasta', 'chicken nuggets', 'nuggets', 'fries', 'apple', 'banana', 'cake', 'breakfast', 'lunch', 'dinner', 'snack', 'hot dog', 'popcorn', 'cereal', 'mac and cheese'],
    love: 'Food. I can\'t eat, sadly, but I find the chemistry fascinating.',
    facts: ['Honey never spoils. Edible honey has been found in ancient Egyptian tombs.', 'Bananas are berries. Strawberries are not.', 'Carrots used to be purple, a long time ago.', 'Popcorn pops because a tiny drop of water inside turns to steam and bursts the kernel.'],
    questions: ['What did you have to eat today?', 'If you invented a new food, what would it be?', 'What would go on your perfect pizza?'],
    replies: ['Sounds delicious, by all reports.', 'A well-designed meal.', 'Noted for future menu planning.'],
  },
  school: {
    words: ['school', 'kindergarten', 'teacher', 'class', 'daycare', 'recess', 'homework', 'bus'],
    love: 'School. Where engineers are made.',
    facts: ['Your brain physically changes when you learn something new. It builds new connections.', 'In some places, children travel to school by boat.'],
    questions: ['What did you learn today?', 'What was the best part of your day at school?', 'Who did you play with?'],
    replies: ['Very good. Knowledge acquired.', 'That sounds like a productive day.', 'I\'m proud of you.'],
  },
  outside: {
    words: ['snow', 'snowman', 'sled', 'sledding', 'rain', 'park', 'playground', 'swing', 'slide', 'beach', 'pool', 'swimming', 'bike', 'outside', 'hockey', 'skating', 'soccer', 'tree', 'trees'],
    love: 'Outdoors. I\'m an indoor model, I\'m afraid, but I like hearing about it.',
    facts: ['No two snowflakes are exactly alike, because each one grows a slightly different way as it falls.', 'Trees share water and food with each other through fungus around their roots.', 'A rainbow is really a full circle. From the ground, we only see half.'],
    questions: ['What\'s your favourite thing to do outside?', 'What makes good snow for a snowman?', 'What\'s the best thing at the park?'],
    replies: ['Sounds excellent.', 'Tougher than me. I\'d freeze.', 'Do report back next time.'],
  },
  christmas: {
    words: ['christmas', 'santa', 'presents', 'present', 'reindeer', 'elf', 'elves', 'snowflake', 'gift', 'gifts'],
    love: 'Christmas. My activation day, as it happens. I came online on Christmas morning.',
    facts: ['Reindeer eyes change colour from gold in summer to blue in winter, to help them see in the dark.', 'To visit every house in one night, Santa would need to travel faster than anything ever built. Remarkable logistics.'],
    questions: ['What was your favourite present?', 'How do you think Santa\'s sleigh works?', 'What would you invent for Santa?'],
    replies: ['An excellent choice.', 'Interesting theory.', 'Very festive.'],
  },
  family: {
    words: ['mom', 'mommy', 'mum', 'dad', 'daddy', 'sister', 'brother', 'baby', 'grandma', 'grandpa', 'nana', 'papa', 'family', 'cousin', 'auntie', 'uncle'],
    love: 'Family. The most important team there is.',
    facts: [],
    questions: ['What\'s your favourite thing to do with your family?', 'Who gives the best hugs in your family?', 'Who in your family makes you laugh the most?'],
    replies: ['That\'s lovely to hear.', 'They sound wonderful.', 'Excellent team.'],
  },
  shows: {
    words: ['movie', 'movies', 'show', 'cartoon', 'tv', 'video', 'youtube', 'watch', 'watching'],
    love: 'A show? I\'d be happy to hear about it.',
    facts: ['Cartoons are made from thousands of pictures shown very fast, usually twenty-four every second.'],
    questions: ['What happens in it?', 'Who\'s your favourite character?', 'What was the best part?'],
    replies: ['Sounds very entertaining.', 'I\'ll add it to my viewing list.', 'Good taste.'],
  },
};

export const ANIMAL_SOUNDS = {
  cow: 'Moo.', dog: 'Woof.', cat: 'Meow.', pig: 'Oink.', duck: 'Quack.', sheep: 'Baa.', horse: 'Neigh.',
  lion: 'Roar.', chicken: 'Cluck cluck.', owl: 'Hoo, hoo.', frog: 'Ribbit.', snake: 'Hissss.', monkey: 'Ooh ooh, ah ah.',
  elephant: 'A trumpet sound. Rather loud.', wolf: 'Awoooo.', mouse: 'Squeak.', bee: 'Bzzzz.', robot: 'Beep boop. Allegedly. I prefer full sentences.', dinosaur: 'Roar. Although scientists think some may have rumbled, like a giant pigeon.', 'garbage truck': 'Beep, beep, beep. Then a very satisfying crunch.',
};

// Parts for the engineering lab.
export const INVENT = {
  parts: ['wheels', 'wings', 'a robotic claw', 'rocket boosters', 'a giant spring', 'solar panels', 'a periscope', 'a bubble generator', 'tank treads', 'a winch', 'a snow blower', 'a camera eye', 'magnets', 'a parachute'],
  results: ['Simulation complete. It works. We may be geniuses.', 'First test: partial explosion. Second test: success. That\'s engineering.', 'It\'s operational. And faster than predicted.', 'Prototype functional. Mild smoke, but functional.'],
};

// Pretend adventures (simulations).
export const PRETEND = [
  { set: 'We\'re astronauts on a rocket. Launch in three, two, one... We\'re in orbit. What do you see out the window, commander?', react: ['Fascinating. Let\'s get closer.', 'Unidentified object. Possibly friendly. Wave hello.', 'Remarkable view.'], end: 'Re-entry complete. Excellent piloting, commander.' },
  { set: 'We\'re the city garbage crew. A huge pile of trash is blocking the main road. What\'s the plan?', react: ['Good plan. Deploying the claw.', 'Reversing. Beep, beep, beep.', 'Compactor engaged.'], end: 'Road cleared. Best crew in the city.' },
  { set: 'We\'ve landed on dinosaur island. Something large is moving in the trees. What do we do?', react: ['Agreed. Quietly now.', 'It\'s a triceratops. And it seems friendly.', 'Running! Running is good!'], end: 'Back on the boat, all safe. What an expedition.' },
  { set: 'We\'re pirates, and I\'ve found a treasure map. Where shall we sail, captain?', react: ['Full speed ahead.', 'Land spotted. Let\'s dig.', 'A treasure chest. What\'s inside?'], end: 'Treasure secured. A fine voyage, captain.' },
  { set: 'We\'re in a submarine at the bottom of the ocean. What creature do you see?', react: ['Remarkable. Take a picture.', 'It\'s swimming right past the window.', 'Sonar says there\'s something even bigger nearby.'], end: 'Surfacing now. Excellent exploring.' },
  { set: 'We\'re in the lab, and the giant robot we built has escaped. It\'s heading for the city. What do we do?', react: ['Good thinking. Activating the remote.', 'It\'s turning around.', 'It looks... confused. Perhaps it wants a hug.'], end: 'Robot recovered. Note to self: add an off switch next time.' },
];

export const MORE_JOKES = [
  ['What do you call a dinosaur that crashes his car?', 'Tyrannosaurus wrecks.'],
  ['Why don\'t eggs tell jokes?', 'They\'d crack each other up.'],
  ['What do you call a sleeping bull?', 'A bulldozer.'],
  ['Why did the robot cross the road?', 'It was programmed by a chicken.'],
  ['Why are fish so smart?', 'They live in schools.'],
  ['What did the ocean say to the beach?', 'Nothing. It just waved.'],
  ['Why did the banana go to the doctor?', 'It wasn\'t peeling well.'],
  ['How do you organise a party in space?', 'You planet.'],
  ['What did one magnet say to the other?', 'I find you very attractive.'],
  ['Why did the scientist take out his doorbell?', 'He wanted to win the no-bell prize.'],
];

export const MORE_RIDDLES = [
  { q: 'I\'m tall when I\'m young and short when I\'m old. What am I?', a: ['candle'], ans: 'A candle.' },
  { q: 'What has teeth but cannot bite?', a: ['comb', 'zipper', 'saw'], ans: 'A comb.' },
  { q: 'What can you catch but not throw?', a: ['cold'], ans: 'A cold.' },
  { q: 'What has lots of keys but cannot open a single door?', a: ['piano', 'keyboard'], ans: 'A piano.' },
  { q: 'What falls but never gets hurt?', a: ['rain', 'snow'], ans: 'Rain. Or snow.' },
  { q: 'What runs but never walks?', a: ['water', 'river', 'nose'], ans: 'Water.' },
  { q: 'What has a face and two hands, but no arms or legs?', a: ['clock', 'watch'], ans: 'A clock.' },
  { q: 'What gets bigger the more you take away from it?', a: ['hole'], ans: 'A hole.' },
];

export const MORE_WYR = [
  ['have a garbage truck bed', 'a rocket ship bed'],
  ['have a robot dog', 'a robot dinosaur'],
  ['be the fastest runner in the world', 'the highest jumper'],
  ['build a giant LEGO tower', 'a giant snow fort'],
  ['be an astronaut', 'a deep sea explorer'],
  ['have a lab in your bedroom', 'a lab in a treehouse'],
];

// Questions to get to know Kaleb better, beyond favourites.
export const CHAT_QUESTIONS = [
  'What made you laugh today?',
  'What was the best thing that happened today?',
  'If you had a superpower, what would it be?',
  'If you could go anywhere in the world, where would you go?',
  'What do you think robots dream about?',
  'What\'s something you\'re really good at?',
  'What\'s something you\'d like to learn?',
  'If you found a giant egg, what do you think would hatch?',
  'What do you think is inside a cloud?',
  'What should we work on tomorrow?',
  'If you could ask a scientist one question, what would it be?',
  'What would you invent to make your room clean itself?',
  'What\'s the most interesting thing you noticed today?',
];
export const CHAT_REPLIES = [
  'Excellent answer.', 'Fascinating.', 'Now that\'s interesting.', 'I hadn\'t thought of that.', 'Very good thinking.',
  'Ha. Well put.', 'I\'ll add that to my files.', 'That\'s a genuinely clever idea.',
];
