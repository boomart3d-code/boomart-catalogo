# Datos del juego «Dumbledore adivina tu personaje» (boomart.pe/adivina) — 29-dic-2026.
# Cada personaje se marca en las preguntas: lo que está en `si` vale 1, lo que está en `duda` vale 0,5 (ambiguo:
# depende del libro o la película, o la gente lo responde distinto) y todo lo demás vale 0.
# Uso:  python adivina/personajes.py            -> escribe adivina/personajes.json
#       python adivina/personajes.py simular    -> juega miles de partidas con errores a propósito y mide aciertos
import json, math, random, sys
from pathlib import Path

PREGUNTAS = [
    ("humano", "¿Tu personaje es humano?"),
    ("mujer", "¿Es mujer (o hembra)?"),
    ("varita", "¿Usa varita?"),
    ("sin_magia", "¿Es muggle o squib (no puede hacer magia)?"),
    ("adulto", "¿Es adulto cuando Harry estudia en Hogwarts?"),
    ("estudiante", "¿Estudia en Hogwarts al mismo tiempo que Harry?"),
    ("profesor", "¿Es o fue profesor en Hogwarts?"),
    ("director", "¿Llegó a dirigir Hogwarts?"),
    ("ministerio", "¿Trabaja en el Ministerio de Magia?"),
    ("ministro", "¿Llegó a ser Ministro de Magia?"),
    ("auror", "¿Es auror (cazador de magos tenebrosos)?"),
    ("gryffindor", "¿Es de Gryffindor?"),
    ("slytherin", "¿Es de Slytherin?"),
    ("ravenclaw", "¿Es de Ravenclaw?"),
    ("hufflepuff", "¿Es de Hufflepuff?"),
    ("weasley", "¿Es de la familia Weasley?"),
    ("malfoy", "¿Es de la familia Malfoy?"),
    ("familia_harry", "¿Es pariente de Harry Potter?"),
    ("black", "¿Está ligado a la familia Black?"),
    ("pelirrojo", "¿Es pelirrojo?"),
    ("rubio", "¿Tiene el pelo rubio o platinado?"),
    ("pelo_negro", "¿Tiene el pelo negro?"),
    ("barba", "¿Tiene barba?"),
    ("gafas", "¿Usa gafas?"),
    ("calvo", "¿Es calvo?"),
    ("viejo", "¿Es muy anciano?"),
    ("mortifago", "¿Es mortífago (seguidor de Voldemort)?"),
    ("orden", "¿Es miembro de la Orden del Fénix?"),
    ("ejercito", "¿Formó parte del Ejército de Dumbledore?"),
    ("villano", "¿Es un villano?"),
    ("muere", "¿Muere en la saga?"),
    ("muere_batalla", "¿Muere en la Batalla de Hogwarts?"),
    ("animago", "¿Puede convertirse en animal?"),
    ("hombre_lobo", "¿Es un hombre lobo?"),
    ("cambia_aspecto", "¿Puede cambiar su aspecto a voluntad?"),
    ("quidditch", "¿Juega en un equipo de quidditch?"),
    ("azkaban", "¿Estuvo preso en Azkaban?"),
    ("vuela", "¿Puede volar sin escoba?"),
    ("mascota", "¿Es la mascota de alguien?"),
    ("libro1", "¿Aparece en el primer libro o película?"),
    ("extranjero", "¿Viene de otro país (fuera de Gran Bretaña)?"),
    ("torneo", "¿Participó en el Torneo de los Tres Magos?"),
    ("trabaja_hogwarts", "¿Trabaja en Hogwarts?"),
    ("amigo_harry", "¿Es amigo cercano de Harry?"),
    ("protagonista", "¿Es uno de los tres protagonistas?"),
    ("padre", "¿Tiene hijos en la saga?"),
    ("horrocrux", "¿Es o lleva dentro un horrocrux?"),
    ("parte_danada", "¿Le falta o tiene dañada alguna parte del cuerpo?"),
    ("gemelo", "¿Tiene un hermano gemelo?"),
    ("criatura", "¿Es una criatura mágica o un animal?"),
    ("elfo", "¿Es un elfo doméstico?"),
    ("fantasma", "¿Es un fantasma o un espíritu?"),
    ("ave", "¿Es un ave?"),
    ("serpiente", "¿Es una serpiente?"),
    ("enorme", "¿Es mucho más grande que una persona?"),
    ("pequeno", "¿Es más bajo que una persona normal?"),
    ("habla", "¿Puede hablar?"),
    ("hagrid_rel", "¿Es familia o mascota de Hagrid?"),
    ("escritor", "¿Escribe libros o artículos?"),
    ("gringotts", "¿Trabaja en el banco Gringotts?"),
    ("objeto", "¿Es un objeto mágico?"),
    ("privet", "¿Vive en Privet Drive?"),
    ("dcao", "¿Enseñó Defensa Contra las Artes Oscuras?"),
    ("pociones", "¿Enseñó Pociones?"),
    ("hijo_muggles", "¿Es un mago hijo de muggles?"),
    ("pareja_weasley", "¿Es pareja de un Weasley?"),
    ("negocio", "¿Tiene una tienda o un negocio?"),
    ("rosa", "¿Le encanta el color rosa?"),
    ("explosiones", "¿Es famoso por hacer explotar cosas o por sus bromas?"),
    ("pelo_rizado", "¿Tiene el pelo muy rizado o enmarañado?"),
    ("perro", "¿Es un perro?"),
    ("gato", "¿Es un gato?"),
    ("arana", "¿Es una araña?"),
    ("gigante", "¿Es un gigante?"),
    ("fuego", "¿Tiene que ver con el fuego?"),
    ("capitan", "¿Fue capitán de un equipo de quidditch?"),
    ("ama_criaturas", "¿Le apasionan las criaturas mágicas?"),
    ("cabras", "¿Tiene algo que ver con cabras?"),
]

H = "humano varita "            # mago o bruja
E = H + "estudiante "           # compañero de Harry en Hogwarts
A = H + "adulto "               # adulto con varita

# (id, nombre, casa G/H/R/S o "", peso de popularidad, sí, duda, frase al adivinar)
PERSONAJES = [
    ("harry", "Harry Potter", "G", 3, E + "gryffindor familia_harry pelo_negro gafas ejercito protagonista quidditch horrocrux libro1 privet pareja_weasley", "muere padre orden", "El niño que vivió."),
    ("ron", "Ron Weasley", "G", 3, E + "gryffindor weasley pelirrojo ejercito amigo_harry protagonista quidditch libro1 padre", "", "El mejor amigo que alguien puede tener."),
    ("hermione", "Hermione Granger", "G", 3, E + "gryffindor mujer ejercito amigo_harry protagonista libro1 hijo_muggles pareja_weasley pelo_rizado", "padre", "La bruja más brillante de su generación."),
    ("ginny", "Ginny Weasley", "G", 2, E + "gryffindor mujer weasley pelirrojo ejercito amigo_harry quidditch libro1", "padre", "La pelirroja que conquistó al Elegido."),
    ("neville", "Neville Longbottom", "G", 2, E + "gryffindor ejercito amigo_harry libro1", "profesor", "El valiente que cortó la cabeza de Nagini."),
    ("luna", "Luna Lovegood", "R", 2, E + "ravenclaw mujer rubio ejercito amigo_harry", "", "La soñadora que veía lo que otros no."),
    ("fred", "Fred Weasley", "G", 2, E + "gryffindor weasley pelirrojo ejercito quidditch gemelo muere muere_batalla libro1 negocio explosiones", "orden", "La mitad más bromista de los gemelos."),
    ("george", "George Weasley", "G", 1.6, E + "gryffindor weasley pelirrojo ejercito quidditch gemelo libro1 negocio explosiones parte_danada", "orden padre", "El gemelo que perdió una oreja."),
    ("percy", "Percy Weasley", "G", 1, H + "gryffindor weasley pelirrojo gafas ministerio libro1", "estudiante adulto", "El prefecto perfecto de los Weasley."),
    ("bill", "Bill Weasley", "G", 1, A + "gryffindor weasley pelirrojo orden gringotts parte_danada", "padre", "El rompedor de maldiciones de Gringotts."),
    ("charlie", "Charlie Weasley", "G", 0.8, A + "gryffindor weasley pelirrojo orden", "quidditch extranjero", "El domador de dragones de Rumania."),
    ("arthur", "Arthur Weasley", "G", 1.3, A + "gryffindor weasley pelirrojo ministerio orden padre", "calvo", "El fanático de los enchufes muggles."),
    ("molly", "Molly Weasley", "G", 1.5, A + "gryffindor weasley pelirrojo mujer orden padre libro1", "", "La que derrotó a Bellatrix: «¡A MI HIJA NO!»."),
    ("dean", "Dean Thomas", "G", 0.7, E + "gryffindor ejercito libro1 pelo_negro", "hijo_muggles", "El artista de Gryffindor."),
    ("seamus", "Seamus Finnigan", "G", 0.8, E + "gryffindor ejercito libro1 explosiones", "extranjero", "El especialista en hacer explotar todo."),
    ("lee", "Lee Jordan", "G", 0.4, E + "gryffindor ejercito libro1 pelo_negro", "explosiones", "El narrador de los partidos de quidditch."),
    ("cho", "Cho Chang", "R", 1, E + "ravenclaw mujer ejercito quidditch pelo_negro", "", "El primer amor de Harry."),
    ("cedric", "Cedric Diggory", "H", 1.5, E + "hufflepuff quidditch torneo muere", "", "El campeón de Hufflepuff."),
    ("wood", "Oliver Wood", "G", 0.7, E + "gryffindor quidditch libro1", "", "El capitán obsesionado con el quidditch."),
    ("lavender", "Lavender Brown", "G", 0.5, E + "gryffindor mujer ejercito rubio", "libro1 muere_batalla", "«¡Ro-Ro!»."),
    ("parvati", "Parvati Patil", "G", 0.5, E + "gryffindor mujer ejercito gemelo pelo_negro", "libro1", "La gemela de Gryffindor."),
    ("padma", "Padma Patil", "R", 0.4, E + "ravenclaw mujer ejercito gemelo pelo_negro", "", "La gemela de Ravenclaw."),
    ("colin", "Colin Creevey", "G", 0.6, E + "gryffindor ejercito hijo_muggles", "muere muere_batalla", "El fan número uno de Harry (y su cámara)."),
    ("draco", "Draco Malfoy", "S", 3, E + "slytherin malfoy rubio mortifago quidditch libro1", "villano padre", "El eterno rival de Harry."),
    ("lucius", "Lucius Malfoy", "S", 1.5, A + "slytherin malfoy rubio mortifago villano azkaban padre", "", "El orgulloso padre de Draco."),
    ("narcissa", "Narcissa Malfoy", "S", 0.8, A + "slytherin malfoy black rubio mujer padre", "mortifago villano", "La madre que mintió a Voldemort."),
    ("crabbe", "Vincent Crabbe", "S", 0.6, E + "slytherin libro1", "muere villano muere_batalla", "El gorila de Draco."),
    ("goyle", "Gregory Goyle", "S", 0.6, E + "slytherin libro1", "villano", "El otro gorila de Draco."),
    ("pansy", "Pansy Parkinson", "S", 0.5, E + "slytherin mujer pelo_negro", "villano", "La que quiso entregar a Harry."),
    ("voldemort", "Lord Voldemort (Tom Ryddle)", "S", 3, A + "slytherin villano muere muere_batalla libro1", "calvo parte_danada vuela estudiante hijo_muggles pelo_negro", "El que no debe ser nombrado."),
    ("bellatrix", "Bellatrix Lestrange", "S", 2, A + "slytherin black mujer mortifago villano azkaban muere muere_batalla pelo_negro pelo_rizado", "", "La mortífaga más fiel y más loca."),
    ("snape", "Severus Snape", "S", 3, A + "slytherin mortifago orden profesor director dcao pociones pelo_negro muere libro1", "villano hijo_muggles vuela", "«Siempre»."),
    ("slughorn", "Horace Slughorn", "S", 0.9, A + "slytherin profesor pociones", "viejo calvo", "El coleccionista de alumnos famosos."),
    ("umbridge", "Dolores Umbridge", "S", 2, A + "slytherin mujer ministerio profesor dcao director villano rosa", "pequeno", "«Ejem, ejem»."),
    ("dumbledore", "Albus Dumbledore", "G", 3, A + "gryffindor profesor director orden barba gafas viejo muere libro1", "parte_danada", "¡Yo mismo! ¿Pensabas en mí?"),
    ("mcgonagall", "Minerva McGonagall", "G", 2, A + "gryffindor mujer profesor orden animago libro1 gafas trabaja_hogwarts", "director viejo", "La profesora que se convierte en gata."),
    ("hagrid", "Rubeus Hagrid", "G", 3, "adulto gryffindor profesor trabaja_hogwarts orden barba enorme azkaban libro1 pelo_negro amigo_harry pelo_rizado", "humano varita", "El guardabosques semigigante."),
    ("flitwick", "Filius Flitwick", "R", 1, A + "ravenclaw profesor trabaja_hogwarts libro1 pequeno", "humano", "El diminuto maestro de Encantamientos."),
    ("sprout", "Pomona Sprout", "H", 0.6, A + "hufflepuff mujer profesor trabaja_hogwarts", "", "La profesora de Herbología."),
    ("lupin", "Remus Lupin", "G", 2, A + "gryffindor profesor dcao orden hombre_lobo muere muere_batalla padre", "", "El profesor hombre lobo."),
    ("lockhart", "Gilderoy Lockhart", "R", 1.3, A + "ravenclaw profesor dcao rubio escritor", "villano", "El mago más vanidoso del mundo."),
    ("quirrell", "Quirinus Quirrell", "R", 1, A + "ravenclaw profesor dcao villano muere libro1", "", "El profesor del turbante."),
    ("trelawney", "Sybill Trelawney", "R", 1, A + "mujer profesor gafas trabaja_hogwarts pelo_rizado", "ravenclaw", "La adivina de las profecías."),
    ("moody", "Alastor «Ojoloco» Moody", "", 1.3, A + "auror orden parte_danada muere", "profesor dcao", "«¡Alerta permanente!»."),
    ("barty_jr", "Barty Crouch Jr.", "", 0.8, A + "mortifago villano azkaban cambia_aspecto", "profesor dcao muere", "El impostor que se hizo pasar por Moody."),
    ("filch", "Argus Filch", "", 1.2, "humano adulto sin_magia trabaja_hogwarts libro1", "viejo", "El conserje gruñón (y squib)."),
    ("pomfrey", "Poppy Pomfrey", "", 0.5, A + "mujer trabaja_hogwarts", "libro1", "La enfermera de Hogwarts."),
    ("hooch", "Madame Hooch", "", 0.5, A + "mujer profesor trabaja_hogwarts libro1", "", "La profesora de vuelo."),
    ("firenze", "Firenze", "", 0.6, "criatura habla profesor trabaja_hogwarts", "enorme libro1", "El centauro que enseñó Adivinación."),
    ("binns", "Profesor Binns", "", 0.4, "fantasma profesor trabaja_hogwarts habla viejo", "", "El fantasma que siguió dando clases."),
    ("sirius", "Sirius Black", "G", 2.5, A + "gryffindor black orden animago azkaban muere pelo_negro amigo_harry familia_harry", "libro1", "El padrino de Harry."),
    ("james", "James Potter", "G", 1.5, A + "gryffindor familia_harry gafas pelo_negro animago orden muere padre", "quidditch libro1", "El papá de Harry."),
    ("lily", "Lily Potter", "G", 1.5, A + "gryffindor familia_harry mujer pelirrojo orden muere padre hijo_muggles", "libro1", "La mamá de Harry."),
    ("pettigrew", "Peter Pettigrew (Colagusano)", "G", 1.2, A + "gryffindor mortifago animago villano muere parte_danada", "mascota libro1 calvo", "La rata traidora."),
    ("tonks", "Nymphadora Tonks", "H", 1.3, A + "hufflepuff mujer auror orden muere muere_batalla padre cambia_aspecto black rosa", "", "La auror que cambia de color de pelo."),
    ("kingsley", "Kingsley Shacklebolt", "", 0.7, A + "auror orden ministerio ministro calvo", "", "El auror que llegó a ministro."),
    ("mundungus", "Mundungus Fletcher", "", 0.5, A + "orden", "azkaban villano negocio", "El ladrón de la Orden."),
    ("aberforth", "Aberforth Dumbledore", "", 0.6, A + "barba viejo negocio", "orden gryffindor", "El hermano del director (y de las cabras)."),
    ("fleur", "Fleur Delacour", "", 1.2, H + "mujer rubio extranjero torneo pareja_weasley", "orden adulto", "La campeona de Beauxbatons."),
    ("krum", "Viktor Krum", "", 1.2, H + "extranjero torneo quidditch pelo_negro", "", "El buscador estrella de Bulgaria."),
    ("maxime", "Madame Maxime", "", 0.5, A + "mujer extranjero torneo enorme", "humano", "La gigantesca directora de Beauxbatons."),
    ("karkaroff", "Igor Karkaroff", "", 0.4, A + "extranjero torneo mortifago azkaban barba muere", "villano", "El director de Durmstrang."),
    ("fudge", "Cornelius Fudge", "", 0.8, A + "ministerio ministro", "villano", "El ministro que no quiso creer."),
    ("scrimgeour", "Rufus Scrimgeour", "", 0.3, A + "ministerio ministro auror muere", "", "El ministro con melena de león."),
    ("crouch_sr", "Barty Crouch Sr.", "", 0.4, A + "ministerio muere padre", "torneo", "El funcionario más estricto del ministerio."),
    ("rita", "Rita Skeeter", "", 0.9, A + "mujer escritor animago rubio pelo_rizado", "villano", "La periodista con pluma a vuelapluma."),
    ("xenophilius", "Xenophilius Lovegood", "", 0.4, A + "escritor rubio padre", "ravenclaw", "El editor de El Quisquilloso."),
    ("grindelwald", "Gellert Grindelwald", "", 1, A + "extranjero villano viejo muere", "rubio", "El mago tenebroso antes de Voldemort."),
    ("greyback", "Fenrir Greyback", "", 0.6, "humano adulto mortifago hombre_lobo villano", "varita barba", "El hombre lobo más cruel."),
    ("ollivander", "Garrick Ollivander", "", 1, A + "viejo libro1 negocio", "", "«La varita elige al mago»."),
    ("figg", "Arabella Figg", "", 0.4, "humano adulto mujer sin_magia orden", "viejo", "La vecina de los gatos."),
    ("newt", "Newt Scamander", "H", 1, A + "hufflepuff escritor", "", "El experto en animales fantásticos."),
    ("vernon", "Vernon Dursley", "", 1.5, "humano adulto sin_magia familia_harry privet padre libro1", "", "El tío que odiaba la magia."),
    ("petunia", "Petunia Dursley", "", 1.2, "humano adulto mujer sin_magia familia_harry privet padre libro1", "rubio", "La tía de Harry."),
    ("dudley", "Dudley Dursley", "", 1.2, "humano sin_magia familia_harry privet libro1 rubio", "", "El primo malcriado (con cola de cerdo)."),
    ("dobby", "Dobby", "", 2.5, "criatura elfo habla muere pequeno", "amigo_harry", "«Dobby es un elfo libre»."),
    ("kreacher", "Kreacher", "", 1, "criatura elfo habla black pequeno viejo", "", "El elfo gruñón de los Black."),
    ("winky", "Winky", "", 0.3, "criatura elfo mujer habla pequeno", "", "La elfina de los Crouch."),
    ("hedwig", "Hedwig", "", 2, "criatura ave mujer mascota vuela muere libro1 pequeno", "", "La lechuza blanca de Harry."),
    ("fawkes", "Fawkes", "", 1.2, "criatura ave vuela", "mascota pequeno", "El fénix de Dumbledore."),
    ("buckbeak", "Buckbeak", "", 1.2, "criatura vuela enorme hagrid_rel", "mascota", "El hipogrifo orgulloso."),
    ("crookshanks", "Crookshanks", "", 0.7, "criatura mascota pequeno", "", "El gato listísimo de Hermione."),
    ("nagini", "Nagini", "", 1.5, "criatura serpiente mujer horrocrux villano muere muere_batalla", "mascota enorme humano animago", "La serpiente de Voldemort."),
    ("aragog", "Aragog", "", 1, "criatura enorme habla hagrid_rel muere", "mascota", "La acromántula gigante."),
    ("fluffy", "Fluffy", "", 0.9, "criatura enorme hagrid_rel mascota libro1", "", "El perro de tres cabezas."),
    ("norbert", "Norberto", "", 0.6, "criatura vuela hagrid_rel mascota libro1", "enorme", "El dragón bebé de Hagrid."),
    ("basilisco", "El basilisco", "", 0.9, "criatura serpiente enorme villano muere", "", "El monstruo de la Cámara Secreta."),
    ("griphook", "Griphook", "", 0.8, "criatura habla gringotts libro1 pequeno", "villano", "El duende de Gringotts."),
    ("grawp", "Grawp", "", 0.5, "criatura enorme hagrid_rel", "habla", "El hermano gigante de Hagrid."),
    ("fang", "Fang", "", 0.5, "criatura hagrid_rel mascota libro1", "", "El perro miedoso de Hagrid."),
    ("norris", "La Señora Norris", "", 0.6, "criatura mascota mujer libro1 pequeno", "", "La gata espía de Filch."),
    ("trevor", "Trevor", "", 0.4, "criatura mascota libro1 pequeno", "", "El sapo que Neville siempre perdía."),
    ("dementor", "Un dementor", "", 1.2, "criatura vuela villano", "", "El guardián de Azkaban que te roba la alegría."),
    ("nick", "Nick Casi Decapitado", "G", 0.8, "fantasma gryffindor habla parte_danada libro1 vuela", "", "El fantasma de Gryffindor."),
    ("myrtle", "Myrtle la Llorona", "R", 1.2, "fantasma mujer habla ravenclaw gafas vuela", "", "La fantasma del baño de chicas."),
    ("peeves", "Peeves", "", 0.9, "fantasma habla vuela libro1 explosiones", "pequeno", "El poltergeist más travieso."),
    ("baron", "El Barón Sanguinario", "S", 0.4, "fantasma slytherin habla vuela libro1", "", "El fantasma de Slytherin."),
    ("dama_gris", "La Dama Gris", "R", 0.4, "fantasma ravenclaw mujer habla vuela", "", "La fantasma de Ravenclaw."),
    ("sombrero", "El Sombrero Seleccionador", "", 1, "objeto habla libro1", "viejo", "¡El que elige tu casa!"),
]

# facilidad de cada pregunta para un fan casual: multiplica su ganancia (menos de 1 = se pregunta más tarde)
FACIL = {"libro1": .55, "hijo_muggles": .7, "cabras": .7, "muere_batalla": .75, "horrocrux": .8, "parte_danada": .8, "rosa": .8, "pelo_rizado": .8,
         "torneo": .85, "azkaban": .85, "dcao": .85, "ejercito": .85, "privet": .85, "cambia_aspecto": .85, "explosiones": .85, "black": .85,
         "padre": .85, "vuela": .85, "pequeno": .85, "pociones": .9, "gringotts": .9, "ministerio": .9, "extranjero": .9, "habla": .9,
         "adulto": .95, "enorme": .95, "humano": 1.15, "mujer": 1.1, "estudiante": 1.1, "criatura": 1.1, "gryffindor": 1.05,
         "slytherin": 1.05, "villano": 1.05, "profesor": 1.05, "weasley": 1.05}
PRIMERAS = ["humano", "mujer", "estudiante", "villano", "criatura"]   # la primera pregunta sale de aquí (se entiende al toque)

# marcas añadidas tras la primera simulación (animales y personajes que se confundían)
EXTRA = {
    "fluffy": ("perro", ""), "fang": ("perro", ""), "sirius": ("", "perro"),
    "crookshanks": ("gato", ""), "norris": ("gato", ""), "mcgonagall": ("", "gato"),
    "aragog": ("arana", ""), "grawp": ("gigante", ""), "hagrid": ("ama_criaturas", "gigante"), "maxime": ("", "gigante"),
    "fawkes": ("fuego", ""), "norbert": ("fuego", ""),
    "wood": ("capitan", ""), "cedric": ("capitan", ""), "harry": ("", "capitan"), "charlie": ("ama_criaturas", "capitan"),
    "newt": ("ama_criaturas", ""), "luna": ("", "ama_criaturas"), "aberforth": ("cabras", ""),
    "lavender": ("", "pareja_weasley"),
}

RESP = {"si": 0, "psi": 1, "nose": 2, "pno": 3, "no": 4}
# probabilidad de cada respuesta según el valor real (1 sí, 0,5 dudoso, 0 no); el orden es si, probablemente sí, no sé, probablemente no, no
VER = {1.0: [0.74, 0.14, 0.04, 0.04, 0.04], 0.5: [0.16, 0.2, 0.28, 0.2, 0.16], 0.0: [0.04, 0.04, 0.04, 0.14, 0.74]}


def tabla():
    ids = [p for p, _ in PREGUNTAS]
    filas = []
    for pid, nombre, casa, peso, si, duda, frase in PERSONAJES:
        v = {}
        for k in si.split():
            assert k in ids, (pid, k)
            v[k] = 1.0
        for k in duda.split():
            assert k in ids, (pid, k)
            v[k] = 0.5
        mas_si, mas_duda = EXTRA.get(pid, ("", ""))
        for k in mas_si.split():
            assert k in ids, (pid, k)
            v[k] = 1.0
        for k in mas_duda.split():
            assert k in ids, (pid, k)
            v[k] = 0.5
        filas.append({"id": pid, "n": nombre, "casa": casa, "peso": peso, "frase": frase, "v": v})
    return ids, filas


def valor(c, q):
    return c["v"].get(q, 0.0)


def matriz(ids, cs):
    """LIK[c, q, r] = probabilidad de que respondan r si el personaje c tiene el valor que tiene en la pregunta q."""
    import numpy as np
    filas = {1.0: VER[1.0], 0.5: VER[0.5], 0.0: VER[0.0]}
    return np.array([[filas[valor(c, q)] for q in ids] for c in cs], dtype=float)


def ganancia(post, LIK, hechas):
    """Ganancia de información de cada pregunta (lo mismo que hace la página en JavaScript)."""
    import numpy as np
    p = post / post.sum()
    w = p[:, None, None] * LIK                       # (C, Q, 5)
    s = w.sum(0)                                     # (Q, 5)
    with np.errstate(divide="ignore", invalid="ignore"):
        wl = np.where(w > 0, w * np.log(w), 0).sum(0)
        sl = np.where(s > 0, s * np.log(s), 0)
    h_cond = (sl - wl).sum(1)                        # entropía esperada después de preguntar
    h0 = -(p * np.log(np.where(p > 0, p, 1))).sum()
    g = (h0 - h_cond) * FACTOR
    g[list(hechas)] = -1
    if not hechas:                                    # primera pregunta: una fácil
        g = np.where(PRIMERA_MASCARA, g, -1)
    return g


def jugar(obj, ids, cs, LIK, azar, error=0.07, umbral=0.85, max_preg=25, max_intentos=3):
    import numpy as np
    post = np.array([c["peso"] for c in cs], dtype=float)
    hechas = set()
    n = 0
    for intento in range(max_intentos):
        while n < max_preg:
            p = post / post.sum()
            if p.max() >= umbral and n >= 4:
                break
            g = ganancia(post, LIK, hechas)
            orden = np.argsort(-g)
            q = int(orden[0] if azar.random() < 0.7 else orden[1])   # un poco de variedad entre partidas
            hechas.add(q)
            n += 1
            v = valor(cs[obj], ids[q])
            if v == 0.5:
                r = azar.choice(["si", "psi", "nose", "pno", "no"])
            elif azar.random() < error:
                r = azar.choice(["no", "pno"] if v == 1 else ["si", "psi"])
            elif azar.random() < 0.06:
                r = "nose"
            else:
                r = ("si" if azar.random() < 0.85 else "psi") if v == 1 else ("no" if azar.random() < 0.85 else "pno")
            post = post * LIK[:, q, RESP[r]]
            post = post / post.max()
        mejor = int(np.argmax(post))
        if mejor == obj:
            return intento + 1, n
        post[mejor] = 0                 # descartado: sigue preguntando
        max_preg = n + 6
    return None, n


def simular(rondas=60, semilla=7):
    import numpy as np
    global FACTOR, PRIMERA_MASCARA
    ids, cs = tabla()
    FACTOR = np.array([FACIL.get(q, 1.0) for q in ids])
    PRIMERA_MASCARA = np.array([q in PRIMERAS for q in ids])
    LIK = matriz(ids, cs)
    azar = random.Random(semilla)
    primera = total = 0
    preguntas, fallos, confusiones = [], {}, {}
    for i, c in enumerate(cs):
        for _ in range(rondas):
            res, n = jugar(i, ids, cs, LIK, azar)
            total += 1
            primera += res == 1
            if res:
                preguntas.append(n)
            else:
                fallos[c["n"]] = fallos.get(c["n"], 0) + 1
    print(f"personajes: {len(cs)} · preguntas: {len(ids)} · partidas: {total}")
    print(f"acierta al primer intento: {primera / total:.1%} · en 3 intentos: {len(preguntas) / total:.1%}")
    print(f"preguntas promedio hasta acertar: {sum(preguntas) / len(preguntas):.1f} · máximo: {max(preguntas)}")
    peores = sorted(fallos.items(), key=lambda x: -x[1])[:15]
    print("más difíciles (partidas perdidas de " + str(rondas) + "):", ", ".join(f"{n} {k}" for n, k in peores))


def iguales():
    """Pares de personajes con exactamente las mismas marcas (imposibles de distinguir)."""
    ids, cs = tabla()
    vistos = {}
    for c in cs:
        firma = tuple(sorted(c["v"].items()))
        if firma in vistos:
            print("IGUALES:", vistos[firma], "=", c["n"])
        vistos[firma] = c["n"]


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "simular":
        iguales()
        simular()
    else:
        ids, cs = tabla()
        out = {"preguntas": [{"id": p, "t": t, "f": FACIL.get(p, 1.0)} for p, t in PREGUNTAS], "primeras": PRIMERAS,
               "verosimilitud": {str(k): v for k, v in VER.items()},
               "personajes": cs}
        dest = Path(__file__).with_name("personajes.json")
        dest.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print("escrito", dest, len(cs), "personajes,", len(ids), "preguntas")
