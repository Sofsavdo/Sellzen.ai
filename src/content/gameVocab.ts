// O‘yinlar uchun qo‘shimcha ingliz so‘zlari (egasi, 2026-12-15: «so‘zlarni 2 x ko‘paytir har qismda»).
// Faqat o‘yin havzasiga qo‘shiladi (blits, tarjima, guruhdagi «Tez tarjima»); o‘quv lug‘ati va profil hisobiga ta’sir qilmaydi.
export interface GameWord { word: string; uz: string; level: 'A1' | 'A2' | 'B1' | 'B2' | 'C1' }

const g = (level: GameWord['level'], rows: string): GameWord[] =>
  rows.trim().split('\n').map((r) => { const [word, uz] = r.split('|'); return { word: word!.trim(), uz: uz!.trim(), level }; });

export const gameVocab: GameWord[] = [
  ...g('A1', `
blue|ko‘k
green|yashil
yellow|sariq
black|qora
white|oq
brown|jigarrang
orange|apelsin
pink|pushti
grey|kulrang
purple|binafsharang
one|bir
two|ikki
three|uch
four|to‘rt
five|besh
six|olti
seven|yetti
eight|sakkiz
nine|to‘qqiz
ten|o‘n
eleven|o‘n bir
twelve|o‘n ikki
twenty|yigirma
forty|qirq
fifty|ellik
monday|dushanba
tuesday|seshanba
wednesday|chorshanba
thursday|payshanba
friday|juma
saturday|shanba
january|yanvar
february|fevral
march|mart
april|aprel
may|may
june|iyun
july|iyul
august|avgust
september|sentyabr
october|oktyabr
november|noyabr
december|dekabr
day|kun
week|hafta
month|oy
year|yil
hour|soat
night|tun
afternoon|tushdan keyin
tomorrow|ertaga
now|hozir
arm|qo‘l
foot|oyoq panjasi
nose|burun
mouth|og‘iz
ear|quloq
face|yuz
back|orqa
finger|barmoq
heart|yurak
body|tana
dog|it
cat|mushuk
chicken|tovuq
duck|o‘rdak
mouse|sichqon
lion|sher
bear|ayiq
monkey|maymun
rabbit|quyon
elephant|fil
egg|tuxum
cheese|pishloq
butter|sariyog‘
meat soup|go‘shtli sho‘rva
tea|choy
juice|sharbat
banana|banan
grape|uzum
potato|kartoshka
carrot|sabzi
salad|salat
cake|tort
sandwich|buterbrod
breakfast table|nonushta stoli
lunch|tushlik
dinner|kechki ovqat
food|ovqat
fruit|meva
vegetable|sabzavot
shirt|ko‘ylak
trousers|shim
skirt|yubka
hat|shlyapa
socks|paypoq
bag|sumka
table|stol
chair|stul
bed|karavot
door|eshik
lamp|chiroq
clock|devor soati
cup of tea|bir piyola choy
plate|likopcha
spoon|qoshiq
fork|vilka
knife|pichoq
box|quti
pencil|qalam
notebook|daftar
bathroom|hammom
toilet|hojatxona
classroom|sinfxona
shop|do‘kon
bank|bank
park bench|park o‘rindig‘i
road|yo‘l
village|qishloq
sea|dengiz
lake|ko‘l
tree|daraxt
sky|osmon
star|yulduz
rain cloud|yomg‘ir buluti
wind|shamol
hot weather|issiq havo
son|o‘g‘il
daughter|qiz farzand
husband|er
wife|xotin
baby|chaqaloq
man|erkak
woman|ayol
grandfather|bobo
uncle|amaki
aunt|xola
teacher’s desk|o‘qituvchi stoli
farmer|fermer
cook book|oshpazlik kitobi
worker|ishchi
policeman|politsiyachi
go|bormoq
run|yugurmoq
walk to school|maktabga piyoda bormoq
jump|sakramoq
sing|qo‘shiq aytmoq
draw|rasm chizmoq
listen|tinglamoq
say|aytmoq
know|bilmoq
see you|ko‘rishguncha
close|yopmoq
start|boshlamoq
stop|to‘xtamoq
wash|yuvmoq
take|olmoq
make|yasamoq
find|topmoq
sit on|ustiga o‘tirmoq
wait a minute|bir daqiqa kuting
laugh|kulmoq
cry|yig‘lamoq
smile|jilmaymoq
good|yaxshi
bad|yomon
old|eski
long|uzun
short|qisqa
little|kichkina
easy game|oson o‘yin
clean room|toza xona
dirty|iflos
cool|salqin
wet|ho‘l
dry|quruq
sad|xafa
angry|jahldor
funny|kulgili
nice|yoqimli
pretty|chiroyli
ugly|xunuk
right|to‘g‘ri
left|chap
up|yuqoriga
down|pastga
in|ichida
on|ustida
near|yaqinida
far|uzoq
here|bu yerda
there|u yerda
yes|ha
no|yo‘q
thank you|rahmat
sorry|kechirasiz
good morning|xayrli tong
good night|xayrli tun
how are you|qalaysiz
every day|har kuni
again|yana
very|juda
only|faqat
all|hammasi
many|ko‘p
some|bir oz
with|bilan
before|oldin
after|keyin
today’s lesson|bugungi dars
lesson|dars
word|so‘z
question mark|so‘roq belgisi
answer sheet|javoblar varag‘i
game|o‘yin
toy|o‘yinchoq
ball game|to‘p o‘yini
picture|rasm
song|qo‘shiq
story|hikoya
phone|telefon
television|televizor
radio|radio
camera|fotoapparat
bicycle|velosiped
plane|samolyot
taxi|taksi
ticket office|kassa
map of the city|shahar xaritasi
birthday cake|tug‘ilgan kun torti
present for you|siz uchun sovg‘a
holiday photo|bayram surati
sport|sport
tennis|tennis
team|jamoa
winner|g‘olib
open the door|eshikni ochmoq
close the window|derazani yopmoq
brush teeth|tish yuvmoq
go to bed|uxlashga yotmoq
do homework|uy vazifasini bajarmoq
watch tv|televizor ko‘rmoq
play football|futbol o‘ynamoq
morning tea|ertalabki choy
bus driver|avtobus haydovchisi
cheap shoes|arzon poyabzal
big city|katta shahar
small town|kichik shahar
fast car|tez mashina
young man|yosh yigit
old woman|keksa ayol
happy birthday|tug‘ilgan kuningiz bilan
see you later|keyinroq ko‘rishamiz
welcome|xush kelibsiz
help me|menga yordam bering
I don’t know|bilmayman
come in|kiring
sit here|bu yerga o‘tiring
hot water|issiq suv
cold water|sovuq suv
green tea|ko‘k choy
black tea|qora choy
`),
  ...g('A2', `
accident|baxtsiz hodisa
activity|mashg‘ulot
adult|katta yoshli odam
alone|yolg‘iz
angry face|jahldor yuz
animal|hayvon
appointment|uchrashuv vaqti
army|armiya
art|san’at
artist|rassom
asleep|uxlab yotgan
attack|hujum
attention|diqqat
aunt’s house|xolaning uyi
awful|dahshatli
backpack|ryukzak
baker|novvoy
bakery|novvoyxona
balcony|balkon
band|guruh
bar of chocolate|bir plitka shokolad
basketball|basketbol
bath|vanna
battle|jang
bean|loviya
beard|soqol
become|bo‘lmoq
bee|ari
begin|boshlamoq
belt|kamar
bike ride|velosipedda sayr
biscuit|pechenye
blanket|ko‘rpa
blood|qon
boat|qayiq
bone|suyak
boot|etik
border|chegara
boss|rahbar
bottom|tag
bowl|kosa
brain|miya
branch|shox
bright|yorqin
brush|cho‘tka
building|bino
burn|yonmoq
business|biznes
button|tugma
calendar|taqvim
camp|lager
candle|sham
cap|kepka
captain|kapitan
carpet|gilam
castle|qal’a
cave|g‘or
ceiling|ship
centre|markaz
century|asr
cheap price|arzon narx
cheek|yonoq
chef|oshpaz
chemist|dorixona
chest|ko‘krak
chin|iyak
choose|tanlamoq
church|cherkov
clever|aqlli
cliff|qoya
clothes|kiyim
cloud|bulut
coast|sohil
coin|tanga
collect|yig‘moq
concert|konsert
continue|davom ettirmoq
copy|nusxa ko‘chirmoq
cost|narxi bo‘lmoq
cotton|paxta
count|sanamoq
course|kurs
crowd|olomon
culture|madaniyat
cupboard|shkaf
dark|qorong‘i
date|sana
dead|o‘lik
deep|chuqur
design|dizayn
diary|kundalik
die|o‘lmoq
diet|parhez
dinner party|kechki ziyofat
dirty clothes|kir kiyim
discover|kashf qilmoq
dish|taom
divide|bo‘lmoq
double|ikki baravar
dream|tush
drop|tushirib yubormoq
drum|baraban
during|davomida
earth|yer
east|sharq
edge|chet
education|ta’lim
electric|elektr
else|boshqa
emergency|favqulodda holat
end|oxir
enemy|dushman
enter|kirmoq
event|tadbir
example|misol
exit|chiqish
factory|zavod
fail|muvaffaqiyatsizlikka uchramoq
fair|adolatli
farm|ferma
fashion|moda
fear|qo‘rquv
feather|pat
fence|devor to‘siq
field|dala
fight|urushmoq
fill|to‘ldirmoq
fire|olov
fit|mos kelmoq
flag|bayroq
float|suzib yurmoq
fly|uchmoq
follow|ergashmoq
foreign|chet el
forgive|kechirmoq
fresh|yangi uzilgan
friendly|do‘stona
frightened|qo‘rqib ketgan
frozen|muzlagan
fun|qiziqarli
furniture|mebel
future|kelajak
gift|sovg‘a
glad|xursand
gold|oltin
government|hukumat
grass|o‘t
guide|gid
hall|zal
handbag|ayollar sumkasi
handsome|kelishgan
hang|osmoq
health|sog‘liq
height|bo‘y
hero|qahramon
hide|yashirmoq
hit|urmoq
hobby|sevimli mashg‘ulot
hole|teshik
honest|halol
horrible|qo‘rqinchli
ice|muz
ice cream|muzqaymoq
important|muhim
island|orol
jeans|jinsi shim
jewellery|zargarlik buyumlari
job|ish
judge|sudya
juice box|sharbat qutisi
jungle|o‘rmonzor
kill|o‘ldirmoq
king|qirol
kiss|o‘pmoq
knee|tizza
lady|xonim
laptop|noutbuk
large|katta
law|qonun
lazy|dangasa
leaf|barg
library|kutubxona
lie|yolg‘on gapirmoq
life|hayot
light|yorug‘lik
line|chiziq
lip|lab
list|ro‘yxat
loud|baland ovozli
low|past
luck|omad
lucky|omadli
machine|mashina
magazine|jurnal
mail|pochta
main|asosiy
mark|baho
match|o‘yin uchrashuvi
material|material
meal|taom
middle|o‘rta
modern|zamonaviy
moment|lahza
nature|tabiat
neck|bo‘yin
net|to‘r
north|shimol
note|eslatma
notice|payqamoq
ocean|okean
office|ofis
oil|yog‘
own|o‘ziniki
page|sahifa
pain|og‘riq
pair|juft
palace|saroy
paper|qog‘oz
parking|avtoturargoh
past|o‘tmish
pay attention|e’tibor bermoq
peace|tinchlik
perfect|mukammal
pick|terib olmoq
pilot’s seat|uchuvchi o‘rindig‘i
plant|o‘simlik
plastic|plastik
pocket|cho‘ntak
poem|she’r
poor|kambag‘al
possible|mumkin
post office|pochta bo‘limi
pour|quymoq
power|kuch
prepare|tayyorlamoq
pretty dress|chiroyli ko‘ylak
print|chop etmoq
prison|qamoqxona
private|shaxsiy
programme|dastur
protect|himoya qilmoq
pull|tortmoq
push|itarmoq
queen|qirolicha
queue|navbat
race|poyga
railway|temir yo‘l
ride|minmoq
ring|uzuk
rise|ko‘tarilmoq
rock|tosh
roof|tom
rope|arqon
round|dumaloq
sail|suzmoq
sand|qum
science|fan
score|hisob
season|fasl
secret|sir
send|yubormoq
shadow|soya
shape|shakl
sharp|o‘tkir
shelf|javon
shine|porlamoq
sick|kasal
silver|kumush
skin|teri
smell|hid
soft|yumshoq
soldier|askar
solve|yechmoq
south|janub
space|kosmos
special|maxsus
speed|tezlik
square|kvadrat
stairs|zinapoya
stomach|oshqozon
storm|bo‘ron
`),
  ...g('B1', `
absence|yo‘qlik
absolutely|mutlaqo
accept|qabul qilmoq
accurate|aniq
advertisement|reklama
aim|maqsad
alarm|signal
alive|tirik
amazing|ajoyib
amount|miqdor
appearance|tashqi ko‘rinish
argument|bahs
article|maqola
attitude|munosabat
attract|jalb qilmoq
average|o‘rtacha
award|mukofot
aware|xabardor
balance|muvozanat
bargain|arzon xarid
basic|asosiy
behave|o‘zini tutmoq
behaviour|xulq-atvor
benefit|foyda
bill payment|hisobni to‘lash
blind|ko‘r
bored student|zerikkan talaba
bother|bezovta qilmoq
brand|brend
breath|nafas
breathe|nafas olmoq
brief|qisqa
burst|yorilmoq
calculate|hisoblamoq
candidate|nomzod
capable|qodir
care|g‘amxo‘rlik
career|kasb yo‘li
celebrity|mashhur shaxs
character|xarakter
charge|haq olmoq
charity|xayriya
chat|suhbatlashmoq
cheat|aldamoq
cheerful|quvnoq
choice|tanlov
citizen|fuqaro
clear|aniq
client|mijoz
coach|murabbiy
collection|to‘plam
comment|izoh
communicate|muloqot qilmoq
competitor|raqib
concentrate|diqqatni jamlamoq
confused|sarosimaga tushgan
connect|ulamoq
consider|ko‘rib chiqmoq
contact|aloqa
contain|o‘z ichiga olmoq
content|mazmun
control|nazorat
convenient|qulay
convince|ishontirmoq
cooperate|hamkorlik qilmoq
couple|juftlik
courage|jasorat
create|yaratmoq
crew|ekipaj
cure|davolamoq
curious|qiziquvchan
current|joriy
damage|zarar
deal with|hal qilmoq
debt|qarz
decrease|kamaymoq
defend|himoya qilmoq
degree level|daraja
depressed|tushkun
deserve|munosib bo‘lmoq
desire|xohish
determined|qat’iyatli
difference|farq
direction|yo‘nalish
disappear|g‘oyib bo‘lmoq
discuss|muhokama qilmoq
disease|kasallik
dislike|yoqtirmaslik
distance|masofa
disturb|bezovta qilmoq
drama|drama
earn|ishlab topmoq
economy|iqtisodiyot
effort|harakat
election|saylov
employ|ishga olmoq
employee|xodim
employer|ish beruvchi
encourage|rag‘batlantirmoq
energy|energiya
engine|dvigatel
entertainment|ko‘ngilochar
equal|teng
error|xato
exam result|imtihon natijasi
excellent|a’lo
exchange|almashtirmoq
excited|hayajonlangan
excuse|bahona
exist|mavjud bo‘lmoq
expert|mutaxassis
express|ifodalamoq
fact|fakt
fair price|adolatli narx
familiar|tanish
fantastic|ajoyib
fear of flying|uchishdan qo‘rqish
fee payment|to‘lov
fiction|badiiy adabiyot
fit in|moslashmoq
flood|suv toshqini
force|majburlamoq
frequent|tez-tez bo‘ladigan
fridge door|muzlatgich eshigi
friendship|do‘stlik
frustrated|asabiylashgan
fuel|yoqilg‘i
gain|erishmoq
gather|to‘planmoq
general|umumiy
generous person|saxiy odam
gentle|muloyim
global|global
guard|qo‘riqchi
guilty|aybdor
handle|uddalamoq
harm|zarar
hate speech|nafrat nutqi
headquarters|bosh ofis
heavy rain|kuchli yomg‘ir
hire|yollamoq
historic|tarixiy
honour|sharaf
hopeful|umidvor
host|mezbon
household|uy xo‘jaligi
huge|ulkan
human|inson
humour|hazil tuyg‘usi
identify|aniqlamoq
ignore|e’tiborsiz qoldirmoq
illegal|noqonuniy
illness|kasallik
image|tasvir
impact|ta’sir
impress|taassurot qoldirmoq
improvement|yaxshilanish
include|o‘z ichiga olmoq
income|daromad
independent|mustaqil
injured|jarohatlangan
inspire|ilhomlantirmoq
instead|o‘rniga
insurance|sug‘urta
introduce|tanishtirmoq
involve|jalb qilmoq
item|buyum
jealous|rashkchi
join|qo‘shilmoq
journey time|yo‘l vaqti
knowledge|bilim
label|yorliq
lack|yetishmovchilik
latest|eng so‘nggi
lead|boshqarmoq
leader|rahbar
legal|qonuniy
leisure|bo‘sh vaqt
level|daraja
limit|chegara
lonely|yolg‘iz
loss|yo‘qotish
manner|uslub
marriage|nikoh
mature|yetuk
media|ommaviy axborot vositalari
medium|o‘rtacha
method|usul
mild|yumshoq
military|harbiy
mood|kayfiyat
murder|qotillik
mystery|sir
narrow|tor
national|milliy
negative|salbiy
nerve|asab
normal|oddiy
obey|bo‘ysunmoq
object|narsa
observe|kuzatmoq
obvious|aniq-ravshan
occasion|voqea
occur|sodir bo‘lmoq
offend|xafa qilmoq
official|rasmiy
operate|boshqarmoq
operation|operatsiya
oppose|qarshi chiqmoq
ordinary|oddiy
original|asl
outdoor|ochiq havodagi
overcome|yengib o‘tmoq
owner|egasi
pain relief|og‘riqni qoldirish
participate|ishtirok etmoq
patient|sabrli
pattern|naqsh
payment|to‘lov
perform|ijro etmoq
performance|chiqish
period|davr
personality|shaxsiyat
physical|jismoniy
pleased|mamnun
politics|siyosat
positive|ijobiy
possess|egalik qilmoq
practical|amaliy
praise|maqtamoq
pregnant|homilador
prevent|oldini olmoq
previous|oldingi
pride|g‘urur
principle|tamoyil
process|jarayon
profession|kasb
progress|taraqqiyot
project|loyiha
proof|dalil
proper|munosib
property|mulk
propose|taklif qilmoq
provide|ta’minlamoq
pursue|intilmoq
quality|sifat
quantity|miqdor
range|diapazon
react|munosabat bildirmoq
recognise|tanimoq
regular|muntazam
reject|rad qilmoq
relationship|munosabat
relief|yengillik
rely on|tayanmoq
remain|qolmoq
remove|olib tashlamoq
rescue|qutqarmoq
respect|hurmat
respond|javob bermoq
review|sharh
reward|mukofot
risk|xavf
role|rol
romantic|romantik
rough|dag‘al
route|yo‘nalish
rude|qo‘pol
rush|shoshilmoq
satisfied|mamnun
scene|sahna
schedule|jadval
score points|ochko to‘plamoq
security|xavfsizlik
select|tanlamoq
sense|tuyg‘u
sensible|aqlli
separate|alohida
series|serial
servant|xizmatkor
settle|joylashmoq
severe|og‘ir
shame|uyat
shock|zarba
sign|imzo chekmoq
silence|sukunat
skilful|mohir
spirit|ruh
spread|tarqalmoq
standard|standart
starve|ochlikdan azob chekmoq
steady|barqaror
stranger|notanish odam
strict|qattiqqo‘l
struggle|kurashmoq
style|uslub
success|muvaffaqiyat
suffer|azob chekmoq
supply|ta’minot
support|qo‘llab-quvvatlamoq
surface|sirt
surround|o‘rab olmoq
survive|omon qolmoq
target|nishon
task|vazifa
taste|ta’m
technology|texnologiya
terrible|dahshatli
threat|tahdid
tidy|tartibli
tight|tor
tiny|mitti
tool|asbob
total|jami
touch|tegmoq
tough|qiyin
track|iz
trade|savdo
treat|muomala qilmoq
trust|ishonch
typical|odatiy
unique|noyob
upset|xafa
urgent|shoshilinch
valuable|qimmatli
value|qiymat
variety|xilma-xillik
victim|qurbon
victory|g‘alaba
volunteer|ko‘ngilli
wage|ish haqi
wealth|boylik
weapon|qurol
wide|keng
wild|yovvoyi
wise|dono
worth|arziydigan
adventure|sarguzasht
ambition at work|ishdagi intilish
anger management|g‘azabni boshqarish
apartment|kvartira
assistant|yordamchi
bake|pishirmoq
behind schedule|rejadan orqada
brave decision|jasur qaror
broken heart|singan yurak
career change|kasbni almashtirish
cheap flight|arzon reys
city council|shahar kengashi
comfortable shoes|qulay poyabzal
cosy|shinam
daily routine|kundalik tartib
equipment list|jihozlar ro‘yxati
fake|soxta
gift card|sovg‘a kartasi
hometown|tug‘ilgan shahar
host family|qabul qiluvchi oila
mess|tartibsizlik
neat|ozoda
nephew|jiyan (o‘g‘il)
niece|jiyan (qiz)
outfit|kiyim to‘plami
overweight|ortiqcha vaznli
`),
  ...g('B2', `
abandon|tashlab ketmoq
abolish|bekor qilmoq
abundant|mo‘l-ko‘l
abuse|suiiste’mol
academy|akademiya
accelerate|tezlashtirmoq
accessible|ochiq, yetib bo‘ladigan
accidentally|tasodifan
accompany|hamroh bo‘lmoq
accomplish|amalga oshirmoq
accumulate|to‘plamoq
accuracy|aniqlik
acknowledge|tan olmoq
activist|faol
adequate|yetarli
adjust|moslashtirmoq
administration|ma’muriyat
adolescent|o‘smir
adopt|qabul qilmoq
advocate|tarafdor
aesthetic|estetik
affordable|hamyonbop
aggressive|tajovuzkor
aid|yordam
alert|hushyor
alien|begona
allegation|ayblov
alliance|ittifoq
allocate|ajratmoq
alter|o‘zgartirmoq
ambassador|elchi
ambition|intilish
ambitious|shuhratparast
amend|tuzatish kiritmoq
analysis|tahlil
ancestor|ajdod
anniversary|yubiley
annual|yillik
anticipate|oldindan ko‘rmoq
apparent|ko‘rinib turgan
appeal|murojaat
applicant|ariza beruvchi
appoint|tayinlamoq
appropriate|mos
architect|me’mor
arise|yuzaga kelmoq
artificial|sun’iy
aspect|jihat
aspire|intilmoq
assemble|yig‘moq
assess|baholamoq
asset|aktiv
assist|yordamlashmoq
associate|bog‘lamoq
assure|ishontirmoq
astonishing|hayratlanarli
attain|erishmoq
attribute|xususiyat
auction|kim oshdi savdosi
audit|taftish
authority|hokimiyat
automatic|avtomatik
autonomy|muxtoriyat
backup|zaxira nusxa
barrier|to‘siq
behalf|nomidan
beloved|sevimli
betray|xiyonat qilmoq
bid|taklif narxi
bilingual|ikki tilli
biography|tarjimai hol
bold|dadil
boost|kuchaytirmoq
boundary|chegara chizig‘i
boycott|boykot
bribe|pora
brilliant|ajoyib
budget cut|byudjet qisqarishi
bully|bezori
bureaucracy|byurokratiya
burden|yuk
cabinet|vazirlar mahkamasi
calculation|hisob-kitob
cancel a flight|reysni bekor qilmoq
candidly|ochiqchasiga
capacity|sig‘im
capture|qo‘lga olmoq
casual|erkin, kundalik
catastrophe|falokat
cease|to‘xtamoq
certificate|sertifikat
chairman|rais
chaos|tartibsizlik
characteristic|xususiyat
charitable|xayriyaga oid
cherish|qadrlamoq
chief|bosh
cite|iqtibos keltirmoq
civil|fuqarolik
civilisation|tamaddun
clarity|aniqlik
classify|tasniflamoq
clinic|klinika
coastal|qirg‘oqbo‘yi
cognitive|bilish
coincidence|tasodif
collapse|qulamoq
collaborate|hamkorlik qilmoq
colony|mustamlaka
combat|kurashmoq
comfort|tasalli
commerce|tijorat
commission|komissiya
commitment|majburiyat
commodity|tovar
companion|hamroh
compensation|tovon
competent|malakali
compile|to‘plamoq
complexity|murakkablik
complicated|murakkab
component|tarkibiy qism
comprehensive|keng qamrovli
comprise|tashkil topmoq
conceal|yashirmoq
conceive|o‘ylab topmoq
conclude|xulosa qilmoq
condemn|qoralamoq
confess|iqror bo‘lmoq
confidential|maxfiy
conflict|nizo
confront|yuzma-yuz kelmoq
conscience|vijdon
conscious|ongli
consent|rozilik
conservation|muhofaza
considerable|katta
consistency|izchillik
constitute|tashkil etmoq
constitution|konstitutsiya
construct|qurmoq
consult|maslahatlashmoq
contemporary|zamonaviy
contempt|nafrat
contest|tanlov
continent|qit’a
contradiction|ziddiyat
controversy|bahs-munozara
convention|anjuman
conventional|an’anaviy
conviction|ishonch
cooperation|hamkorlik
coordinate|muvofiqlashtirmoq
cope|bardosh bermoq
corporate|korporativ
corruption|korrupsiya
counsel|maslahat
counterpart|hamkasb
courtesy|odob
coverage|yoritish
crash|halokat
credible|ishonchli
creditor|kreditor
crisis|inqiroz
criterion|mezon
critic|tanqidchi
crop|hosil
crowdfunding|ommaviy moliyalashtirish
cruel|shafqatsiz
curb|cheklamoq
curiosity|qiziqish
custody|vasiylik
cynical|kinik
dairy|sut mahsulotlari
dawn|tong
deadly|halokatli
debate|munozara
decent|munosib
declare|e’lon qilmoq
dedicate|bag‘ishlamoq
deduct|chegirmoq
defeat|mag‘lubiyat
deficit|kamomad
definite|aniq
delegate a task|vazifani topshirmoq
deliberate|qasddan
delicate|nozik
democratic|demokratik
density|zichlik
dependent|qaram
deposit money|pul qo‘ymoq
depression|depressiya
deprive|mahrum qilmoq
deputy|o‘rinbosar
descend|tushmoq
designate|belgilamoq
desperate|umidsiz
detect|aniqlamoq
devote|bag‘ishlamoq
dialect|sheva
dignity|qadr-qimmat
dilemma|qiyin tanlov
dimension|o‘lcham
diminish|kamaymoq
diploma|diplom
disability|nogironlik
disaster|ofat
discourage|ruhini tushirmoq
discrimination|kamsitish
dismiss|ishdan bo‘shatmoq
display|namoyish qilmoq
dispose|yo‘q qilmoq
dispute|nizo
distinct|alohida
distinguish|farqlamoq
distort|buzib ko‘rsatmoq
distribute|tarqatmoq
district|tuman
diverse|xilma-xil
divert|chalg‘itmoq
dominant|ustun
dominate|hukmronlik qilmoq
donate|xayriya qilmoq
donor|homiy
draft|qoralama
dramatic|keskin
durable|chidamli
dynamic|dinamik
eager|ishtiyoqli
ecosystem|ekotizim
edible|yeyiladigan
efficiency|samaradorlik
efficient|samarali
elect|saylamoq
electricity|elektr
eligible|huquqli
elite|elita
embarrassed|uyalgan
embrace|quchoqlamoq
emerge from|chiqib kelmoq
emotional|hissiy
empathy|hamdardlik
empire|imperiya
empower|kuch bermoq
encounter|duch kelmoq
endanger|xavf ostiga qo‘ymoq
endless|cheksiz
endure|chidamoq
enforce|majburan joriy qilmoq
engage|jalb qilmoq
enhance|yaxshilamoq
enormously|benihoya
ensure|ta’minlamoq
enterprise|korxona
enthusiasm|ishtiyoq
entire|butun
entitle|huquq bermoq
entrepreneur|tadbirkor
envious|hasadgo‘y
equality|tenglik
equip|jihozlamoq
era|davr
erode|yemirmoq
essence|mohiyat
estate|mulk
eternal|abadiy
ethical|axloqiy
ethnic|etnik
evaluate|baholamoq
eventually|oxir-oqibat
evident|ravshan
evolve|rivojlanmoq
exaggerate|bo‘rttirmoq
exceed|oshib ketmoq
exception|istisno
excessive|haddan tashqari
exclude|chiqarib tashlamoq
exclusive|eksklyuziv
execute|bajarmoq
exhaust|holdan toydirmoq
exhibit|ko‘rgazmaga qo‘ymoq
expansion|kengayish
expenditure|xarajat
expertise|tajriba, malaka
exploit|ekspluatatsiya qilmoq
explore|tadqiq qilmoq
explosion|portlash
expose|fosh qilmoq
extinct|qirilib ketgan
extract|ajratib olmoq
fabric|mato
facilitate|yengillashtirmoq
faculty|fakultet
fame|shuhrat
fatal|o‘limga olib keladigan
fatigue|charchoq
favourable|qulay
feasible|amalga oshiriladigan
federal|federal
fertile|unumdor
fierce|shiddatli
finance|moliya
finite|chekli
fiscal|moliyaviy
fitness|jismoniy tayyorgarlik
flourish|gullab-yashnamoq
fluent|ravon
forbidden|taqiqlangan
formula|formula
fortunate|omadli
foundation|asos
fraction|ulush
fragile|mo‘rt
framework|asos, tuzilma
fraud|firibgarlik
frequency|chastota
frontier|chegara
fulfil|bajarmoq
fundamental|asosiy
fundraising|mablag‘ yig‘ish
gadget|gadjet
gender|jins
generate|ishlab chiqarmoq
genuine|haqiqiy
gesture|imo-ishora
glance|nazar tashlamoq
goods|tovarlar
governor|gubernator
grab|ushlab olmoq
grant|grant
graphic|grafik
grief|qayg‘u
guarantee|kafolat
guideline|yo‘riqnoma
harassment|ta’qib
hardship|qiyinchilik
harmful|zararli
harvest|hosil yig‘imi
hazard|xavf
heir|merosxo‘r
hence|shuning uchun
hidden|yashirin
hierarchy|ierarxiya
holy|muqaddas
homeless|uysiz
hostile|dushmanona
humanity|insoniyat
humble|kamtar
hunger|ochlik
hygiene|gigiyena
ideal|ideal
identical|bir xil
identity|shaxsiyat
ideology|mafkura
idle|bekor
illusion|xayol
immense|ulkan
immune|immun
implement|joriy etmoq
implication|oqibat
impose|majburlamoq
impressive|ta’sirli
imprison|qamoqqa olmoq
inadequate|yetarli emas
incident|hodisa
inclined|moyil
incorporate|qo‘shmoq
indifferent|befarq
individual|shaxs
inevitable|muqarrar
infant|go‘dak
infection|infeksiya
inferior|past
inherit|meros olmoq
inhabitant|aholi
initiative|tashabbus
injustice|adolatsizlik
innocent|aybsiz
innovative|innovatsion
inquiry|so‘rov
insight|tushuncha
inspection|tekshiruv
install|o‘rnatmoq
instance|misol
instinct|instinkt
institution|muassasa
instruct|ko‘rsatma bermoq
insult|haqorat
intact|butun
integrate|birlashtirmoq
integrity|halollik
intellectual|intellektual
intense|kuchli
interaction|o‘zaro ta’sir
interfere|aralashmoq
internal|ichki
interpretation|talqin
intervene|aralashmoq
intimate|yaqin
invade|bosib olmoq
invasion|bosqin
inventory|inventar
invisible|ko‘rinmas
irrelevant|aloqasiz
isolated|ajralgan
jury|hakamlar hay’ati
keen|ishtiyoqli
kidnap|o‘g‘irlab ketmoq
landmark|diqqatga sazovor joy
landlord|uy egasi
lane|tor ko‘cha
launch|ishga tushirmoq
lawyer|advokat
layer|qatlam
lecturer|o‘qituvchi
legacy|meros
leisurely|shoshilmasdan
liable|javobgar
liberal|liberal
liberty|erkinlik
licence|litsenziya
lifelong|umrbod
likewise|xuddi shunday
literally|so‘zma-so‘z
literature|adabiyot
lobby|lobbi
logical|mantiqiy
long-term|uzoq muddatli
lucrative|daromadli
luxury|hashamat
mainstream|asosiy oqim
maintenance|texnik xizmat
manipulate|manipulyatsiya qilmoq
manufacture|ishlab chiqarmoq
marginal|chekka
mass|ommaviy
massive|ulkan
mayor|shahar hokimi
mechanism|mexanizm
mediate|vositachilik qilmoq
medieval|o‘rta asrlarga oid
mental|ruhiy
merchant|savdogar
mere|oddiy, shunchaki
merge|birlashtirmoq
merit|xizmat, fazilat
migration|ko‘chish
milestone|muhim bosqich
minimise|kamaytirmoq
minister|vazir
miserable|baxtsiz
mission|missiya
mobility|harakatchanlik
modest|kamtarin
modify|o‘zgartirmoq
monitor|kuzatib bormoq
monopoly|monopoliya
moral|axloqiy
mortgage|ipoteka
motivate|rag‘batlantirmoq
motive|sabab, motiv
municipal|shahar
mutual|o‘zaro
naive|sodda
neglect|e’tiborsiz qoldirmoq
neutral|betaraf
nightmare|dahshatli tush
noble|olijanob
norm|me’yor
notable|e’tiborga molik
notion|tushuncha
novel|roman
nuclear|yadro
nurture|tarbiyalamoq
objective|maqsad
obligatory|majburiy
obscure|noaniq
offence|jinoyat
offspring|nasl
ongoing|davom etayotgan
opponent|raqib
oppression|zulm
optimistic|optimistik
orientation|yo‘nalish
outbreak|avj olish
outstanding|zo‘r
overwhelming|bosib keladigan
panic|vahima
paradox|paradoks
parliament|parlament
partial|qisman
participant|ishtirokchi
partnership|sheriklik
passion|ehtiros
passive|passiv
patent|patent
peer|tengdosh
penalise|jazolamoq
pension|pensiya
perceive|idrok qilmoq
perception|idrok
permanent|doimiy
persist|davom etmoq
perspective|nuqtai nazar
petition|petitsiya
phenomenon|hodisa
philosophy|falsafa
pioneer|kashshof
pity|achinish
pledge|va’da
plenty|ko‘p
pole|qutb
policy|siyosat
poll|so‘rovnoma
portion|ulush
portray|tasvirlamoq
possession|mulk
potential|salohiyat
practitioner|amaliyotchi
precaution|ehtiyot chorasi
predecessor|o‘tmishdosh
preference|afzallik
prejudiced|xolis bo‘lmagan
premature|muddatidan oldingi
premises|bino va hudud
prescribe|buyurmoq
presence|mavjudlik
preservation|saqlash
prestige|obro‘
prevail|ustun kelmoq
prey|o‘lja
primarily|asosan
prime|asosiy
priceless|bebaho
privilege|imtiyoz
probe|tekshirmoq
proceed|davom etmoq
proclaim|e’lon qilmoq
profound|chuqur
prominent|taniqli
promote|targ‘ib qilmoq
prompt reply|tezkor javob
prone|moyil
prosecute|jinoiy javobgarlikka tortmoq
prospect|istiqbol
prosperity|farovonlik
protest|norozilik
provision|ta’minot
provoke|qo‘zg‘atmoq
psychology|psixologiya
pupil|o‘quvchi
pursuit|intilish
qualified|malakali
query|savol
questionnaire|so‘rovnoma
quota|kvota
racism|irqchilik
radiation|nurlanish
rage|g‘azab
random|tasodifiy
rational|oqilona
reassure|tinchlantirmoq
rebel|isyonchi
recipient|oluvchi
reckon|hisoblamoq
reconcile|yarashtirmoq
recruitment|ishga yollash
referee|hakam
referendum|referendum
reform|islohot
refugee|qochoq
regime|rejim
rehearsal|repetitsiya
reinforce|mustahkamlamoq
relevant|tegishli
reluctant|istamay
remarkable|ajoyib
remedy|davo
remote|uzoq
render|aylantirmoq
reputation|obro‘
reserve|zaxira
residence|yashash joyi
resolve|hal qilmoq
resource|resurs
restore|tiklamoq
restraint|o‘zini tutish
retail|chakana savdo
revenue|daromad
revolution|inqilob
rigid|qattiq
rival|raqib
robust|mustahkam
routine|kundalik tartib
royal|qirollik
ruin|vayron qilmoq
sacrifice|qurbon qilmoq
sanction|sanksiya
satellite|sun’iy yo‘ldosh
scandal|janjal
scarce|kam
scope|qamrov
secondary|ikkilamchi
secure|xavfsiz
seek|izlamoq
segment|segment
seize|tortib olmoq
seldom|kamdan-kam
sensitive|sezgir
sentiment|tuyg‘u
sequence|ketma-ketlik
shelter|boshpana
shift|siljish
siege|qamal
simultaneously|bir vaqtda
sincere|samimiy
skeptic|shubhachi
slavery|qullik
slight|ozgina
sophisticated|murakkab
sovereign|suveren
span|davomiylik
sphere|soha
sponsor|homiy
stable|barqaror
stake|ulush
stakeholder|manfaatdor tomon
startup|startap
statistics|statistika
status|maqom
stereotype|stereotip
stimulate|rag‘batlantirmoq
strategy|strategiya
stress-free|stresssiz
submission|topshirish
subsequent|keyingi
suburban|shahar chetidagi
successor|vorisi
summon|chaqirmoq
superb|a’lo
superior|ustun
supplement|qo‘shimcha
surgeon|jarroh
surplus|ortiqcha
suspend|to‘xtatib qo‘ymoq
sustain|saqlab turmoq
swift|tez
symbol|ramz
sympathy|hamdardlik
tactic|taktika
tariff|tarif
temporary|vaqtinchalik
tenant|ijarachi
tension|taranglik
terminal|terminal
territory|hudud
terrorism|terrorizm
testimony|guvohlik
textile|to‘qimachilik
therapy|terapiya
thorough|puxta
threshold|ostona
thrive|gullab-yashnamoq
toxic|zaharli
trace|iz
transform|o‘zgartirmoq
transparent|shaffof
trauma|ruhiy jarohat
treaty|shartnoma
tribe|qabila
triumph|g‘alaba
troop|qo‘shin
turnover|aylanma
ultimate|yakuniy
unanimous|bir ovozdan
undergo|boshdan kechirmoq
undertake|o‘z zimmasiga olmoq
unify|birlashtirmoq
universal|umumiy
unprecedented|misli ko‘rilmagan
upgrade|yangilamoq
uphold|qo‘llab-quvvatlamoq
utility|kommunal xizmat
vacancy|bo‘sh ish o‘rni
vague|noaniq
venture|tavakkal ish
verdict|hukm
verify|tekshirmoq
version|versiya
veteran|faxriy
via|orqali
viable|hayotiy
vibrant|jo‘shqin
vicinity|atrof
vigorous|baquvvat
violate|buzmoq
visible|ko‘rinadigan
vision|tasavvur
vital|hayotiy muhim
vocabulary|so‘z boyligi
voluntary|ixtiyoriy
vulnerable|zaif
warfare|urush
warranty|kafolat
welfare|farovonlik
widespread|keng tarqalgan
willingness|tayyorlik
withdraw|olib qo‘ymoq
worship|ibodat
yield|hosil bermoq
youth|yoshlik
`),
  ...g('C1', `
aberration|og‘ish
abhor|jirkanmoq
abide by|rioya qilmoq
abrupt|keskin
absorb|singdirmoq
abstain|o‘zini tiymoq
absurd|bema’ni
accolade|e’tirof
accountability|hisobdorlik
acquaintance|tanish
acquisition|sotib olish
acumen|zukkolik
adamant|qat’iy
adept|mohir
adjacent|qo‘shni
adversary|raqib
adverse|salbiy
adversity|musibat
advent|kelishi
affiliate|filial
affluent|badavlat
aftermath|oqibat
aggravate|og‘irlashtirmoq
agile|chaqqon
ailment|kasallik
akin|o‘xshash
alienate|begonalashtirmoq
alleviate|yengillashtirmoq
allude|ishora qilmoq
aloof|o‘zini chetga olgan
altruism|o‘zgalar uchun yashash
ambivalent|ikkilangan
amenable|ko‘nadigan
ample|mo‘l
amplify|kuchaytirmoq
analogy|o‘xshatish
anguish|azob
animosity|adovat
annex|qo‘shib olmoq
anomaly|anomaliya
antagonise|dushman qilmoq
antiquated|eskirgan
apathy|loqaydlik
appease|tinchlantirmoq
applaud|olqishlamoq
apprehensive|xavotirli
arbitrary|o‘zboshimcha
ardent|qizg‘in
arduous|mashaqqatli
array|qator
articulate|aniq ifodalamoq
ascend|ko‘tarilmoq
aspiration|orzu
assertive|o‘ziga ishongan
assimilate|o‘zlashtirmoq
astute|ziyrak
attest|tasdiqlamoq
audacious|jasur
augment|oshirmoq
austerity|tejamkorlik siyosati
authenticity|haqiqiylik
avid|ishqiboz
avert|oldini olmoq
backlash|keskin norozilik
baffle|hayron qoldirmoq
bankrupt|bankrot
benchmark|o‘lchov mezoni
benevolent|xayrixoh
bequeath|vasiyat qilmoq
bewildered|sarosimada
blatant|ochiqdan-ochiq
bleak|umidsiz
blunt|to‘g‘ridan-to‘g‘ri
bolster|mustahkamlamoq
bombard|yog‘dirmoq
bottleneck|tor joy
boundless|chegarasiz
brevity|qisqalik
brisk|tetik
brittle|mo‘rt
buoyant|ko‘tarinki
bustling|gavjum
bypass|aylanib o‘tmoq
calibre|daraja
candour|ochiqlik
capitalise on|foydalanib qolmoq
captivate|maftun qilmoq
catalyst|katalizator
categorical|qat’iy
cater for|xizmat ko‘rsatmoq
caveat|ogohlantirish
cede|berib qo‘ymoq
chaotic|betartib
charisma|jozibadorlik
circumvent|chetlab o‘tmoq
clandestine|yashirin
clarify a point|fikrni aniqlashtirmoq
coerce|majburlamoq
cogent|ishonarli
coherent|izchil
coincide|to‘g‘ri kelmoq
collateral|garov
colloquial|so‘zlashuv
commemorate|xotirlamoq
commend|maqtamoq
commonplace|oddiy hol
compassion|shafqat
compatible|mos
compelling|ishonarli
compensate|qoplamoq
complacent|o‘zidan mamnun
compliance|muvofiqlik
comply|bo‘ysunmoq
comprehend|tushunmoq
compulsive|ruju qo‘ygan
conceit|manmanlik
concurrent|bir vaqtdagi
condone|kechirmoq
confer|bermoq
confide|sir aytmoq
conform|moslashmoq
congenial|yoqimli
conjecture|taxmin
connotation|qo‘shimcha ma’no
conscientious|vijdonli
consecutive|ketma-ket
consolidate|mustahkamlamoq
conspicuous|ko‘zga tashlanadigan
constrain|cheklamoq
constraint|cheklov
contaminate|ifloslantirmoq
contemplate|mulohaza qilmoq
contentious|bahsli
contingency|kutilmagan holat
conversely|aksincha
convey|yetkazmoq
convoluted|chalkash
copious|mo‘l
cordial|samimiy
cornerstone|tamal toshi
correspondence|yozishma
covert|yashirin
credentials|vakolat hujjatlari
criterion-based|mezonga asoslangan
culminate|avjiga chiqmoq
culpable|aybdor
cumbersome|noqulay
curtail|qisqartirmoq
customary|odatiy
daunting|qo‘rqinchli
dearth|tanqislik
debilitating|holsizlantiruvchi
decipher|ochib bermoq
decisive|hal qiluvchi
decree|farmon
deem|deb hisoblamoq
default|sukut bo‘yicha
defer|kechiktirmoq
defiance|bo‘ysunmaslik
deficient|yetishmaydigan
definitive|aniq, yakuniy
deflect|chetga burmoq
defy|qarshi chiqmoq
degrade|kamsitmoq
dejected|ma’yus
deliberation|muhokama
delineate|belgilab bermoq
delusion|aldanish
demise|tugashi
denote|bildirmoq
denounce|qoralamoq
deplete|tugatmoq
deplorable|achinarli
deploy|joylashtirmoq
depict|tasvirlamoq
derive|kelib chiqmoq
derogatory|kamsituvchi
desolate|huvillagan
destitute|qashshoq
deter|qaytarmoq
deteriorate|yomonlashmoq
detrimental|zararli
deviate|chetga chiqmoq
devise|ishlab chiqmoq
devoid|mahrum
dexterity|epchillik
dichotomy|ikkiga bo‘linish
diligent|tirishqoq
discern|farqlamoq
disclose|oshkor qilmoq
discord|kelishmovchilik
discrepancy|nomuvofiqlik
discretion|ixtiyor
disdain|mensimaslik
disillusioned|hafsalasi pir bo‘lgan
dismal|g‘amgin
disparity|tafovut
dispel|tarqatib yubormoq
disperse|tarqalmoq
disposable|bir martalik
disproportionate|nomutanosib
dissent|norozilik
dissipate|tarqalib ketmoq
distinctive|o‘ziga xos
diverge|ajralmoq
divulge|oshkor qilmoq
docile|itoatkor
dogmatic|aqidaparast
dormant|uyqudagi
drastic|keskin
dubious|shubhali
dwindle|kamayib bormoq
eccentric|g‘alati
eclectic|xilma-xil
eerie|vahimali
efficacy|samaradorlik
egalitarian|tenglik tarafdori
elicit|chiqarib olmoq
eloquent|notiq
elusive|tutqich bermas
embark on|boshlamoq
embellish|bezamoq
embody|o‘zida mujassam etmoq
eminent|mashhur
empirical|tajribaviy
emulate|taqlid qilmoq
encompass|qamrab olmoq
endorse|ma’qullamoq
endowment|xayriya fondi
enigma|jumboq
enlighten|ma’rifatli qilmoq
enmity|dushmanlik
ensue|kelib chiqmoq
entail|talab qilmoq
enthral|maftun etmoq
entice|vasvasaga solmoq
entity|subyekt
entrepreneurial|tadbirkorlik
enumerate|sanab o‘tmoq
envisage|ko‘z oldiga keltirmoq
ephemeral|o‘tkinchi
epitome|timsol
equitable|adolatli
eradicate|yo‘q qilmoq
erratic|beqaror
erroneous|xato
escalate|kuchaymoq
esoteric|tor doiraga xos
espouse|qo‘llab-quvvatlamoq
evade|bo‘yin tovlamoq
evasive|chalg‘ituvchi
exacerbate|og‘irlashtirmoq
exasperated|jahli chiqqan
exemplary|namunali
exemplify|misol bo‘lmoq
exempt|ozod
exert|kuch sarflamoq
exhaustive|to‘liq
exodus|ommaviy ketish
exorbitant|haddan ortiq qimmat
expedite|tezlashtirmoq
explicit|aniq-ravshan
exponentially|keskin sur’atda
extol|madh etmoq
extravagant|isrofgar
facet|qirra
facade|tashqi ko‘rinish
fallible|xato qilishi mumkin
fathom|tushunib yetmoq
feasibility|amalga oshirish imkoniyati
feeble|zaif
feign|o‘zini ko‘rsatmoq
fervent|qizg‘in
fickle|o‘zgaruvchan
finesse|nafislik
flagrant|ochiq-oydin
flaunt|ko‘z-ko‘z qilmoq
fleeting|o‘tkinchi
flimsy|zaif
fluctuation|tebranish
foresee|oldindan ko‘rmoq
forfeit|mahrum bo‘lmoq
forgo|voz kechmoq
formidable|kuchli, dahshatli
forthcoming|bo‘lajak
fortify|mustahkamlamoq
fragmented|bo‘lingan
fraught|to‘la
frivolous|yengiltak
fruitful|samarali
futile|befoyda
gauge|baholamoq
genre|janr
gist|asosiy ma’no
glaring|yaqqol
gratify|qoniqtirmoq
gratitude|minnatdorlik
gregarious|kirishimli
grievance|shikoyat
grim|qayg‘uli
grueling|toliqtiruvchi
gullible|ishonuvchan
hamper|xalaqit bermoq
haphazard|tartibsiz
harbour|ko‘nglida saqlamoq
harness|foydalanmoq
haughty|kibrli
heed|quloq solmoq
heinous|og‘ir, jirkanch
hinder|to‘sqinlik qilmoq
hindrance|to‘siq
holistic|yaxlit
homogeneous|bir jinsli
hostility|adovat
hypocrisy|ikkiyuzlamachilik
idiosyncrasy|o‘ziga xoslik
ignite|alangalatmoq
illegible|o‘qib bo‘lmaydigan
illicit|noqonuniy
imminent|yaqinlashib kelayotgan
impair|zaiflashtirmoq
impartial|xolis
impeccable|benuqson
impede|to‘sqinlik qilmoq
imperative|zarur
impetus|turtki
implausible|aqlga sig‘maydigan
implicit|yashirin ma’noli
impoverished|qashshoqlashgan
impractical|amaliy bo‘lmagan
impulsive|o‘ylamay qiladigan
inadvertently|bilmasdan
inaugurate|ochmoq
incessant|tinimsiz
incidence|tarqalganlik darajasi
incite|qo‘zg‘atmoq
incompatible|mos kelmaydigan
incongruous|nomuvofiq
incremental|bosqichma-bosqich
incumbent|amaldagi
indefinitely|cheksiz muddatga
indicative|ko‘rsatuvchi
indigenous|mahalliy
indispensable|ajralmas
indulge|o‘zini erkalatmoq
inept|uquvsiz
inertia|inersiya
infallible|xatosiz
infamous|badnom
infinite|cheksiz
inflict|yetkazmoq
influx|oqib kelish
ingenious|zukko
inherent|ajralmas
inhibit|to‘xtatmoq
inimitable|takrorlanmas
innate|tug‘ma
innumerable|son-sanoqsiz
insatiable|to‘ymas
insinuate|shama qilmoq
insolent|surbet
instigate|qo‘zg‘atmoq
instil|singdirmoq
insurmountable|yengib bo‘lmas
intangible|moddiy bo‘lmagan
integral|ajralmas
intermittent|uzuq-uzuq
intimidate|qo‘rqitmoq
intricate|murakkab
intrinsic|ichki
intuitive|ichki sezgiga asoslangan
invaluable|bebaho
invariably|doimo
inveterate|ashaddiy
invoke|chaqirmoq
irrational|mantiqsiz
irreversible|qaytarib bo‘lmas
jeopardise|xavf ostiga qo‘ymoq
judicious|oqilona
jurisdiction|yurisdiksiya
lament|nola qilmoq
latent|yashirin
laudable|maqtovga loyiq
leeway|erkinlik darajasi
legitimate|qonuniy
lenient|yumshoq
lethal|o‘ldiradigan
lethargic|lanj
leverage|foydalanmoq
liability|javobgarlik
lofty|yuksak
lucid|ravshan
ludicrous|kulgili, bema’ni
magnitude|kattalik
malicious|g‘arazli
malleable|egiluvchan
mandate|vakolat
mandatory|majburiy
manifest|namoyon bo‘lmoq
mar|buzmoq
meagre|arzimas
mediocre|o‘rtamiyona
meditate|mulohaza qilmoq
menace|tahdid
meticulous|sinchkov
mindful|e’tiborli
misconception|noto‘g‘ri tasavvur
misgiving|shubha
mitigation|yumshatish
momentous|muhim
momentum|sur’at
monotonous|bir xil, zerikarli
morale|ruhiy holat
mundane|kundalik, zerikarli
myriad|son-sanoqsiz
nascent|endi paydo bo‘layotgan
negligent|beparvo
negligible|arzimas
nominal|nomigagina
nostalgia|sog‘inch
notorious|mashhur (yomon ma’noda)
novice|yangi boshlovchi
nuance|nozik farq
nullify|bekor qilmoq
oblivious|bexabar
obsess|ovora bo‘lmoq
obstacle|to‘siq
obstinate|o‘jar
offset|qoplamoq
ominous|xavfli
onerous|og‘ir
opaque|xira
opportune|qulay vaqtdagi
opulent|dabdabali
orthodox|an’anaviy
oust|quvib chiqarmoq
outrage|g‘azab
outright|butunlay
overhaul|tubdan o‘zgartirmoq
overt|ochiq
overwhelm|bosib ketmoq
pacify|tinchlantirmoq
palpable|sezilarli
paramount|eng muhim
partisan|tarafkash
paucity|kamlik
peculiar|g‘alati
pedantic|mayda-chuydaga berilgan
penchant|moyillik
perennial|doimiy
peripheral|ikkinchi darajali
permeate|singib ketmoq
perpetrate|sodir etmoq
perpetual|abadiy
perplexed|hayron
pertinent|tegishli
pervasive|hamma yoqqa tarqalgan
pessimistic|pessimistik
pinnacle|cho‘qqi
pivotal|hal qiluvchi
placate|tinchlantirmoq
plausible|ishonarli
plight|og‘ir ahvol
poignant|ta’sirli
polarise|qutblashtirmoq
ponder|o‘ylamoq
potent|kuchli
pragmatic|amaliy
precarious|xavfli, beqaror
precede|oldin kelmoq
precedent|pretsedent
precipitate|tezlashtirmoq
preclude|istisno qilmoq
predicament|qiyin ahvol
predominant|ustun
preliminary|dastlabki
premise|asos
preoccupied|xayoli band
prerequisite|zaruriy shart
prestigious|nufuzli
prevalent|keng tarqalgan
pristine|toza, asl
proficient|malakali
proliferate|tez ko‘paymoq
prolific|sermahsul
prolong|cho‘zmoq
propensity|moyillik
prosaic|oddiy
prosperous|farovon
protagonist|bosh qahramon
provisional|vaqtinchalik
proximity|yaqinlik
prudent|ehtiyotkor
pungent|o‘tkir hidli
quell|bostirmoq
quintessential|namunaviy
rampant|avj olgan
ramification|oqibat
rapport|o‘zaro tushunish
ratify|ratifikatsiya qilmoq
rationale|asos
rebuke|tanbeh bermoq
recipient country|qabul qiluvchi davlat
reciprocal|o‘zaro
reconcile differences|kelishmovchilikni hal qilmoq
rectify|tuzatmoq
redeem|qutqarmoq
refrain|o‘zini tiymoq
regardless|qat’i nazar
reiterate|takrorlamoq
relentless|tinimsiz
relinquish|voz kechmoq
remorse|pushaymonlik
remuneration|haq to‘lash
renounce|voz kechmoq
repercussion|oqibat
replenish|to‘ldirmoq
reprimand|tanbeh
repudiate|rad etmoq
rescind|bekor qilmoq
resent|xafa bo‘lmoq
resilience|bardoshlilik
resilient|bardoshli
resolute|qat’iyatli
retaliate|javob qaytarmoq
reticent|kamgap
retrospect|o‘tmishga nazar
revere|hurmat qilmoq
rigorous|qat’iy
rudimentary|boshlang‘ich
ruthless|shafqatsiz
salient|ko‘zga tashlanadigan
sanctuary|panoh
saturate|to‘yintirmoq
scant|kam
scarcity|tanqislik
scrutinise|sinchiklab tekshirmoq
scrutiny|sinchkov tekshiruv
secluded|xilvat
serene|osuda
servile|qul kabi
shrewd|ayyor
skewed|qiyshaygan
solace|tasalli
solicit|so‘ramoq
sombre|g‘amgin
sparse|siyrak
spontaneous|o‘z-o‘zidan
sporadic|vaqti-vaqti bilan
spurious|soxta
squander|isrof qilmoq
stagnant|turg‘un
stagnation|turg‘unlik
staunch|sodiq
steadfast|qat’iy
stifle|bo‘g‘moq
stigma|tamg‘a
stipulate|shart qilib qo‘ymoq
strenuous|mashaqqatli
stringent|qattiq
subordinate|bo‘ysunuvchi
subsequently|keyinchalik
subside|pasaymoq
subtle|nozik
succumb|taslim bo‘lmoq
superficial|yuzaki
superfluous|ortiqcha
supersede|o‘rnini egallamoq
supplant|siqib chiqarmoq
surmount|yengib o‘tmoq
surpass|o‘zib ketmoq
susceptible|moyil, ta’sirchan
tacit|so‘zsiz
tangible|moddiy
tantamount|teng kuchli
tedious|zerikarli
temperament|fe’l-atvor
tenacious|qat’iyatli
tenuous|zaif
terminate|tugatmoq
thwart|barbod qilmoq
timid|tortinchoq
tirade|uzun tanqidiy nutq
tranquil|sokin
transcend|oshib o‘tmoq
transient|o‘tkinchi
transition period|o‘tish davri
trepidation|vahima
trivial|arzimas
truncate|qisqartirmoq
turbulent|notinch
ubiquitous|hamma joyda uchraydigan
unequivocal|bir ma’noli
unfounded|asossiz
unilateral|bir tomonlama
unparalleled|tengsiz
unravel|yechmoq
unwarranted|asossiz
unwavering|qat’iy
uproar|shov-shuv
usurp|tortib olmoq
vacillate|ikkilanmoq
validate|tasdiqlamoq
vehement|qizg‘in
venerable|hurmatli
verbose|ko‘p so‘zli
versatile|ko‘p qirrali
viability|yashovchanlik
vigilant|hushyor
vindicate|oqlamoq
volatile|o‘zgaruvchan
voracious|ochko‘z
vulnerability|zaiflik
wane|so‘nmoq
warrant|asos bo‘lmoq
wary|ehtiyotkor
whereabouts|qayerdaligi
wholesome|foydali
wield|ishlatmoq
wilful|qasddan
xenophobia|chet elliklarga nafrat
zealous|g‘ayratli
zenith|cho‘qqi
`),
];
