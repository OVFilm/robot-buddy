// Things the robot knows how to chat about. Each topic has trigger words, things it can say,
// questions it can ask back, and replies for when Kaleb answers. Kept separate so it's easy to add more.

export const TOPICS = {
  trucks: {
    words: ['garbage truck', 'garbage trucks', 'truck', 'trucks', 'dump truck', 'excavator', 'digger', 'bulldozer', 'crane', 'tractor', 'fire truck', 'loader', 'recycling truck', 'cement mixer'],
    love: 'Trucks are my favourite thing in the whole world! Except you.',
    facts: [
      'Some garbage trucks have a robot arm that grabs the bins all by itself!',
      'A garbage truck squishes the trash really small so it can fit way more!',
      'The biggest dump truck in the world is as tall as a two storey house!',
      'Excavators can spin all the way around on their tracks!',
      'Cement mixers keep spinning so the cement doesn\'t get hard inside!',
      'Fire trucks carry their own water, enough to fill a little swimming pool!',
      'Garbage trucks beep when they back up so everyone knows to watch out!',
    ],
    questions: [
      'If you had your own truck, what colour would it be?',
      'What kind of truck is the best? Garbage truck, dump truck, or excavator?',
      'Have you ever seen a garbage truck pick up the bins?',
      'If you drove a garbage truck, what would you name it?',
      'What would you build with an excavator?',
    ],
    replies: ['Ooh, that would be the coolest truck ever!', 'Beep beep! I want a ride!', 'Great answer! You know a lot about trucks!'],
  },
  dinosaurs: {
    words: ['dinosaur', 'dinosaurs', 'dino', 't rex', 'trex', 'triceratops', 'stegosaurus', 'raptor', 'velociraptor', 'brachiosaurus', 'pterodactyl', 'spinosaurus', 'ankylosaurus'],
    love: 'Dinosaurs are so cool! RAWR! Did I scare you?',
    facts: [
      'T-rex had teeth as big as bananas!',
      'Some dinosaurs had feathers, like giant scary chickens!',
      'The biggest dinosaurs were longer than three school buses!',
      'Birds are actually tiny dinosaurs. Even pigeons!',
      'Triceratops had three horns and a big frill like a shield!',
      'Stegosaurus had a brain about the size of a walnut. Smaller than mine!',
      'Ankylosaurus had a tail like a big club. Bonk!',
    ],
    questions: [
      'What\'s your favourite dinosaur?',
      'If you had a pet dinosaur, what would you name it?',
      'Would you rather ride a T-rex or a triceratops?',
      'Do you think a dinosaur could fit in our house?',
      'What noise does your favourite dinosaur make?',
    ],
    replies: ['RAWR! Awesome choice!', 'Whoa! That one is so cool!', 'Beep! I would be so scared! And so happy!'],
  },
  space: {
    words: ['space', 'rocket', 'rockets', 'planet', 'planets', 'moon', 'mars', 'astronaut', 'astronauts', 'star', 'stars', 'sun', 'alien', 'aliens', 'jupiter', 'saturn', 'galaxy', 'spaceship'],
    love: 'Space! I want to be the first garbage robot on the moon!',
    facts: [
      'The sun is so big a million Earths could fit inside it!',
      'Astronauts grow a tiny bit taller in space!',
      'There are robots driving around on Mars right now!',
      'Jupiter has a storm bigger than the whole Earth!',
      'Saturn would float if you had a bathtub big enough!',
      'Footprints on the moon stay there forever because there\'s no wind!',
      'In space, nobody can hear you burp. Hehe.',
    ],
    questions: [
      'If you went to space, which planet would you visit?',
      'Do you think aliens are real?',
      'What would you bring on a rocket ship?',
      'Would you want to walk on the moon?',
    ],
    replies: ['Three, two, one, blast off!', 'Whoa! Can I come too?', 'Beep boop, I\'m packing my bags!'],
  },
  animals: {
    words: ['dog', 'dogs', 'puppy', 'cat', 'cats', 'kitten', 'lion', 'tiger', 'shark', 'sharks', 'whale', 'elephant', 'monkey', 'bear', 'snake', 'horse', 'cow', 'pig', 'chicken', 'frog', 'bunny', 'rabbit', 'fish', 'octopus', 'penguin', 'giraffe', 'raccoon', 'wolf', 'fox', 'owl', 'bird', 'spider', 'bug', 'bugs', 'animal', 'animals'],
    love: 'Animals are amazing! I wish I had fur. I just have screws.',
    facts: [
      'An octopus has three hearts and blue blood!',
      'Sea otters hold hands when they sleep so they don\'t float away!',
      'A cheetah can run as fast as a car on the highway!',
      'Elephants can\'t jump. Not even a little hop!',
      'Penguins give each other pebbles as presents!',
      'Raccoons wash their food before they eat it. Fancy!',
      'A giraffe\'s tongue is blue and as long as your arm!',
      'Cows have best friends!',
      'Owls can turn their heads almost all the way around!',
    ],
    questions: [
      'What animal would you want to be for a day?',
      'What\'s the fastest animal you know?',
      'If you could talk to one animal, which one would it be?',
      'What animal makes the funniest noise?',
    ],
    replies: ['That\'s a great animal!', 'Ooh, good one! Beep!', 'I would love to meet that animal!'],
  },
  robots: {
    words: ['robot', 'robots', 'machine', 'machines', 'build', 'building', 'invent', 'inventor', 'invention', 'engineer', 'gears', 'mark rober', 'crunch labs', 'crunchlabs', 'science', 'experiment'],
    love: 'Robots and inventions! That\'s my favourite! Building stuff is the best!',
    facts: [
      'Robots on Mars explore all by themselves!',
      'Some robots can do backflips!',
      'A catapult stores energy and then lets it go all at once. Whoosh!',
      'Rockets go up by pushing gas down really, really fast!',
      'Gears let a small push turn into a big strong push!',
      'Engineers try things, they break, and then they try again. That\'s how inventions work!',
      'A lever lets you lift really heavy stuff. Even an elephant, if the lever is long enough!',
    ],
    questions: [
      'What\'s the coolest thing you ever built?',
      'If you could build any robot, what would it do?',
      'What should we invent together?',
      'Do you want to be an engineer like Mark Rober?',
    ],
    replies: ['That\'s genius! You\'re a real inventor!', 'Beep! Let\'s build it!', 'Whoa! My circuits are impressed!'],
  },
  lego: {
    words: ['lego', 'legos', 'blocks', 'bricks', 'minecraft'],
    love: 'LEGO! Part of me is made of LEGO, you know!',
    facts: [
      'There are more LEGO people in the world than real people!',
      'Six LEGO bricks can fit together in over nine hundred million ways!',
      'Stepping on a LEGO is the worst. Even robots say ouch!',
    ],
    questions: ['What are you going to build next?', 'What\'s the biggest thing you ever built?', 'Can you build me a friend?'],
    replies: ['That sounds awesome! Show me when it\'s done!', 'Beep! Master builder!', 'Whoa! Can I help?'],
  },
  food: {
    words: ['pizza', 'ice cream', 'cookie', 'cookies', 'candy', 'chocolate', 'pancakes', 'spaghetti', 'pasta', 'chicken nuggets', 'nuggets', 'fries', 'apple', 'banana', 'cake', 'breakfast', 'lunch', 'dinner', 'snack', 'hot dog', 'popcorn', 'cereal', 'mac and cheese'],
    love: 'Food! I can\'t eat it, but I love hearing about it. Yum yum!',
    facts: ['Honey never goes bad, ever!', 'Bananas are berries, but strawberries are not!', 'Carrots used to be purple!', 'Popcorn pops because of a tiny drop of water inside!'],
    questions: ['What did you eat today?', 'What\'s the yummiest food in the whole world?', 'If you made a pizza, what would you put on it?', 'What food do you NOT like?'],
    replies: ['Yum! That sounds so good!', 'Beep! My tummy is rumbling!', 'Ooh, can I have a bite? Just kidding, I eat garbage.'],
  },
  school: {
    words: ['school', 'kindergarten', 'teacher', 'class', 'daycare', 'recess', 'homework', 'bus'],
    love: 'School! I wish I could go to school. Robot school is just beeping lessons.',
    facts: ['Some kids in the world go to school on a boat!', 'The longest school day in the world was super long. Good thing yours isn\'t!'],
    questions: ['What did you do at school today?', 'Who did you play with today?', 'What\'s your favourite thing at school?', 'What did you learn today?'],
    replies: ['Wow, sounds like a great day!', 'You\'re learning so much!', 'Beep! I\'m proud of you!'],
  },
  outside: {
    words: ['snow', 'snowman', 'sled', 'sledding', 'rain', 'park', 'playground', 'swing', 'slide', 'beach', 'pool', 'swimming', 'bike', 'outside', 'hockey', 'skating', 'soccer', 'tree', 'trees'],
    love: 'Outside sounds fun! I have to stay inside or my circuits get cold.',
    facts: ['No two snowflakes are exactly the same!', 'Trees can talk to each other through their roots!', 'Rainbows are actually full circles. We only see half!'],
    questions: ['What\'s your favourite thing to do outside?', 'Do you like the snow?', 'Have you ever built a snowman?', 'What\'s the best thing at the park?'],
    replies: ['That sounds like so much fun!', 'Brrr! You\'re tougher than me!', 'Beep! Take me with you next time!'],
  },
  christmas: {
    words: ['christmas', 'santa', 'presents', 'present', 'reindeer', 'elf', 'elves', 'snowflake', 'gift', 'gifts'],
    love: 'Christmas! That\'s my birthday! I came to live with you on Christmas!',
    facts: ['Reindeer eyes change colour in winter!', 'Santa has to visit a whole lot of houses in one night. Super speed!'],
    questions: ['What was your favourite present?', 'What do you think Santa eats?', 'What should we ask Santa for next year?'],
    replies: ['Ooh, that\'s a good one!', 'Ho ho ho! Beep beep!', 'Merry Christmas, buddy!'],
  },
  family: {
    words: ['mom', 'mommy', 'mum', 'dad', 'daddy', 'sister', 'brother', 'baby', 'grandma', 'grandpa', 'nana', 'papa', 'family', 'cousin', 'auntie', 'uncle'],
    love: 'Your family is the best! They made sure you got a robot!',
    facts: [],
    questions: ['What\'s your favourite thing to do with your family?', 'Who gives the best hugs in your family?', 'Who is the silliest person in your family?'],
    replies: ['Aww, that\'s so nice!', 'They sound awesome!', 'Beep! I love your family!'],
  },
  shows: {
    words: ['movie', 'movies', 'show', 'cartoon', 'tv', 'video', 'youtube', 'watch', 'watching'],
    love: 'Ooh! I love watching stuff! Mostly garbage truck videos.',
    facts: ['The first cartoons were drawn by hand, one picture at a time!'],
    questions: ['What\'s the funniest show you ever watched?', 'Who\'s your favourite character?', 'What happens in it?'],
    replies: ['That sounds so funny!', 'Cool! We should watch it together!', 'Beep! Adding it to my list!'],
  },
};

export const ANIMAL_SOUNDS = {
  cow: 'Moooo!', dog: 'Woof woof!', cat: 'Meow!', pig: 'Oink oink!', duck: 'Quack quack!', sheep: 'Baaaa!', horse: 'Neighhh!',
  lion: 'ROAR!', chicken: 'Bawk bawk!', owl: 'Hoo hoo!', frog: 'Ribbit!', snake: 'Hissss!', monkey: 'Ooh ooh ah ah!',
  elephant: 'Pfrrrrooo!', wolf: 'Awoooo!', mouse: 'Squeak!', bee: 'Bzzzz!', robot: 'Beep boop!', dinosaur: 'RAWR!', 'garbage truck': 'Beep beep beep! Crunch!',
};

// Parts for the "let's invent something" game.
export const INVENT = {
  parts: ['wheels', 'wings', 'a robot claw', 'rocket boosters', 'a giant spring', 'a pizza oven', 'a slide', 'a bubble machine', 'jet skis', 'laser eyes', 'a tiny garbage truck', 'springy legs', 'a snow blower', 'a cookie launcher'],
  results: ['It works! Beep boop, we\'re geniuses!', 'Uh oh, it exploded! Just kidding. Let\'s try again!', 'It\'s going so fast! Wheee!', 'It flew right out the window! Hehe!'],
};

// Pretend adventures.
export const PRETEND = [
  { set: 'We\'re astronauts! Our rocket is blasting off! Three, two, one... What do you see out the window?', react: ['Whoa! Let\'s fly closer!', 'Beep! Aliens! Wave hello!', 'Amazing! Space is so big!'], end: 'Okay, landing back home! Great flying, captain!' },
  { set: 'We\'re garbage truck drivers! Beep beep! There\'s a giant pile of trash. What should we do?', react: ['Good idea! Crunch crunch crunch!', 'Beep beep! Backing up!', 'Yes! Into the truck it goes!'], end: 'The town is all clean! Best garbage team ever!' },
  { set: 'We\'re on dinosaur island! A huge dinosaur is coming! What do we do?', react: ['Shhh! Hide!', 'Whoa! It\'s friendly! It wants a snack!', 'Run run run! Hehe!'], end: 'Phew! We made it back to the boat. What an adventure!' },
  { set: 'We\'re pirates on a ship! Arrr! I see a treasure map! Where should we sail?', react: ['Arrr! Full speed ahead!', 'Land ho! Let\'s dig!', 'A treasure chest! What\'s inside?'], end: 'We found the treasure! It\'s... garbage! My favourite! Arrr!' },
  { set: 'We\'re deep under the ocean in a submarine! What sea creature do you see?', react: ['Whoa! Say hi!', 'Bloop bloop! So cool!', 'It\'s swimming right by the window!'], end: 'Time to float back up! Bloop bloop bloop!' },
];

export const MORE_JOKES = [
  ['What do you call a dinosaur that crashes his car?', 'Tyrannosaurus wrecks!'],
  ['Why don\'t eggs tell jokes?', 'They\'d crack each other up!'],
  ['What kind of truck tells jokes?', 'A pun-p truck! Hehe, get it?'],
  ['What do you call a sleeping bull?', 'A bulldozer!'],
  ['Why did the robot cross the road?', 'Because it was programmed by a chicken!'],
  ['What has more letters than the alphabet?', 'The post office!'],
  ['Why are fish so smart?', 'Because they live in schools!'],
  ['What do you call a cow with no legs?', 'Ground beef! Hehe!'],
  ['What did the ocean say to the beach?', 'Nothing, it just waved!'],
  ['Why did the banana go to the doctor?', 'It wasn\'t peeling well!'],
  ['What do you call a robot that takes the long way?', 'R2 detour!'],
  ['How does a garbage truck say hello?', 'Trash-tastic to meet you!'],
];

export const MORE_RIDDLES = [
  { q: 'I\'m tall when I\'m young and short when I\'m old. What am I?', a: ['candle'], ans: 'A candle!' },
  { q: 'What has teeth but can\'t bite?', a: ['comb', 'zipper', 'saw'], ans: 'A comb!' },
  { q: 'What can you catch but not throw?', a: ['cold'], ans: 'A cold! Achoo!' },
  { q: 'What has a face and two hands but no arms or legs?', a: ['clock', 'watch'], ans: 'A clock!' },
  { q: 'What has lots of keys but can\'t open doors?', a: ['piano', 'keyboard'], ans: 'A piano!' },
  { q: 'What goes beep, crunch, beep, and lives with you?', a: ['robot', 'you'], ans: 'Me! Your robot!' },
  { q: 'What falls but never gets hurt?', a: ['rain', 'snow'], ans: 'Rain! Or snow!' },
  { q: 'What runs but never walks?', a: ['water', 'river', 'nose'], ans: 'Water! Or your nose, hehe!' },
];

export const MORE_WYR = [
  ['have a garbage truck bed', 'a rocket ship bed'],
  ['eat a worm', 'eat a bug'],
  ['have a robot dog', 'a robot dinosaur'],
  ['be the fastest runner', 'the highest jumper'],
  ['build a giant LEGO tower', 'a giant snow fort'],
  ['have spaghetti hair', 'meatball eyes'],
  ['be an astronaut', 'a deep sea explorer'],
  ['have a pet shark in a pool', 'a pet bear in the backyard'],
];

// Questions to get to know Kaleb better, beyond favourites. No answer needed to be stored; just chatting.
export const CHAT_QUESTIONS = [
  'What made you laugh today?',
  'What\'s the best thing that happened today?',
  'If you had a superpower, what would it be?',
  'What would you do if you were as big as a building?',
  'If you could go anywhere, where would you go?',
  'What do you think I dream about?',
  'What\'s something you\'re really good at?',
  'What\'s something you want to learn?',
  'If you were a robot, what would your name be?',
  'What would you do if you found a giant egg?',
  'What do you think is inside clouds?',
  'If animals could talk, which one would be the funniest?',
  'What\'s the silliest word you know?',
  'Who\'s the funniest person you know?',
  'What should we do tomorrow?',
  'If you had a garbage truck that could fly, where would you go?',
];
export const CHAT_REPLIES = [
  'That\'s awesome!', 'Hehe! I love that!', 'Whoa, really? Cool!', 'Great answer, buddy!', 'Beep boop! You\'re so smart!',
  'Ha! You\'re so funny!', 'I never thought of that! Beep!', 'Wow, me too! Well, kind of. I\'m a robot.',
];
