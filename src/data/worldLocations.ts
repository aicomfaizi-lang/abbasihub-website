export interface ProvinceOrState {
  name: string;
  cities: string[];
}

export interface CountryLocationData {
  code: string;
  name: string;
  flag: string;
  provinceLabel?: string;
  provinces?: ProvinceOrState[];
  cities?: string[];
}

export const TOP_30_COUNTRIES: CountryLocationData[] = [
  {
    code: 'PK',
    name: 'Pakistan',
    flag: '🇵🇰',
    provinceLabel: 'Province / Territory',
    provinces: [
      {
        name: 'Punjab',
        cities: [
          'Lahore',
          'Faisalabad',
          'Rawalpindi',
          'Multan',
          'Gujranwala',
          'Sialkot',
          'Bahawalpur',
          'Sargodha',
          'Sheikhupura',
          'Gujrat',
          'Jhang',
          'Rahim Yar Khan',
          'Kasur',
          'Sahiwal',
          'Okara',
          'Wah Cantt',
          'Dera Ghazi Khan',
          'Chiniot',
          'Kamoke',
          'Mandi Bahauddin',
          'Jhelum',
          'Sadiqabad',
          'Khanewal',
          'Hafizabad',
          'Muzaffargarh',
          'Khanpur',
          'Chakwal',
          'Vehari',
          'Burewala',
          'Bahawalnagar',
          'Attock',
          'Mianwali',
          'Toba Tek Singh',
          'Narowal',
          'Layyah',
          'Pakpattan',
          'Lodhran',
          'Rajanpur',
          'Khushab',
          'Bhakkar',
          'Nankana Sahib',
          'Murree',
          'Taxila',
          'Gujar Khan',
          'Chichawatni',
          'Arifwala',
          'Haroonabad',
          'Hasilpur',
          'Kamalia',
          'Gojra',
          'Samundri',
          'Jaranwala',
          'Muridke',
          'Pattoki',
          'Daska',
          'Wazirabad',
          'Sambrial',
          'Kot Addu',
          'Kabirwala',
          'Shorkot',
          'Ahmadpur East',
          'Liaqatpur',
          'Bhalwal',
          'Kharian',
          'Lalamusa',
          'Jalalpur Jattan',
          'Talagang',
          'Pindi Gheb',
          'Hassan Abdal',
          'Kahuta',
          'Kallar Syedan',
          'Sohawa',
          'Dina',
          'Renala Khurd',
          'Depalpur',
          'Haveli Lakha',
          'Chishtian',
          'Fort Abbas',
          'Minchinabad',
          'Dunyapur',
          'Kahror Pacca',
          'Mailsi',
          'Taunsa',
          'Jampur',
          'Rojhan',
          'Kot Mithan',
          'Alipur',
          'Jatoi',
          'Pasrur',
          'Zafarwal',
          'Shakargarh',
          'Phalia',
          'Malakwal',
          'Pind Dadan Khan',
          'Jauharabad',
          'Quaidabad',
          'Isa Khel',
          'Piplan',
          'Kalur Kot',
          'Darya Khan',
          'Mankera',
          'Chaubara',
          'Karor Lal Esan',
          'Uch Sharif',
          'Yazman',
        ],
      },
      {
        name: 'Sindh',
        cities: [
          'Karachi',
          'Hyderabad',
          'Sukkur',
          'Larkana',
          'Nawabshah (Shaheed Benazirabad)',
          'Mirpur Khas',
          'Jacobabad',
          'Shikarpur',
          'Khairpur',
          'Dadu',
          'Tando Allahyar',
          'Tando Adam',
          'Umerkot',
          'Badin',
          'Thatta',
          'Sanghar',
          'Ghotki',
          'Kandhkot',
          'Kashmore',
          'Jamshoro',
          'Kotri',
          'Sehwan',
          'Moro',
          'Naushahro Feroze',
          'Rohri',
          'Pano Akil',
          'Daharki',
          'Mirpur Mathelo',
          'Tando Muhammad Khan',
          'Matiari',
          'Hala',
          'Sujawal',
          'Mithi',
          'Islamkot',
          'Nagarparkar',
          'Chachro',
          'Kunri',
          'Digri',
          'Jhudo',
          'Kot Ghulam Muhammad',
          'Shahdadkot',
          'Qambar',
          'Ratodero',
          'Mehar',
          'Khairpur Nathan Shah',
          'Johi',
          'Sakrand',
          'Qazi Ahmad',
          'Sinjhoro',
          'Shahdadpur',
          'Khipro',
          'Pir Jo Goth',
          'Ranipur',
          'Gambat',
          'Gharo',
          'Makli',
        ],
      },
      {
        name: 'Khyber Pakhtunkhwa (KPK)',
        cities: [
          'Peshawar',
          'Mardan',
          'Mingora (Swat)',
          'Abbottabad',
          'Kohat',
          'Dera Ismail Khan',
          'Nowshera',
          'Charsadda',
          'Swabi',
          'Mansehra',
          'Bannu',
          'Haripur',
          'Karak',
          'Lakki Marwat',
          'Tank',
          'Hangu',
          'Chitral',
          'Timergara (Lower Dir)',
          'Batkhela (Malakand)',
          'Daggar (Buner)',
          'Alpuri (Shangla)',
          'Upper Dir',
          'Kohistan (Dasu)',
          'Battagram',
          'Torghar',
          'Parachinar (Kurram)',
          'Miranshah (North Waziristan)',
          'Wana (South Waziristan)',
          'Landi Kotal (Khyber)',
          'Khar (Bajaur)',
          'Ghalanai (Mohmand)',
          'Kalaya (Orakzai)',
          'Takht-i-Bahi',
          'Risalpur',
          'Pabbi',
          'Jehangira',
          'Akora Khattak',
          'Tangi',
          'Shabqadar',
          'Topi',
          'Havelian',
          'Balakot',
          'Baffa',
          'Oghi',
          'Ghazi',
          'Saidu Sharif',
          'Kabal',
          'Matta',
          'Bahrain',
          'Kalam',
          'Khwazakhela',
          'Barikot',
          'Paharpur',
          'Kulachi',
          'Thal',
          'Serai Naurang',
        ],
      },
      {
        name: 'Balochistan',
        cities: [
          'Quetta',
          'Turbat (Kech)',
          'Khuzdar',
          'Hub',
          'Chaman',
          'Gwadar',
          'Sibi',
          'Zhob',
          'Loralai',
          'Dera Murad Jamali',
          'Dera Allah Yar',
          'Usta Muhammad',
          'Mastung',
          'Kalat',
          'Nushki',
          'Kharan',
          'Panjgur',
          'Pasni',
          'Ormara',
          'Jiwani',
          'Uthal (Lasbela)',
          'Bela',
          'Awaran',
          'Barkhan',
          'Kohlu',
          'Dera Bugti',
          'Sui',
          'Jafarabad',
          'Nasirabad',
          'Sohbatpur',
          'Dhadar (Kachhi)',
          'Jhal Magsi',
          'Harnai',
          'Ziarat',
          'Pishin',
          'Qilla Abdullah',
          'Qilla Saifullah',
          'Musakhail',
          'Sherani',
          'Washuk',
          'Dalbandin (Chagai)',
          'Taftan',
          'Surab',
          'Wadh',
          'Mach',
        ],
      },
      {
        name: 'Islamabad Capital Territory (ICT)',
        cities: [
          'Islamabad',
          'Barakahu',
          'Rawat',
          'Tarnol',
          'Shah Allah Ditta',
          'Bani Gala',
          'Chak Shahzad',
          'Sihala',
          'Nilore',
          'Golra',
        ],
      },
      {
        name: 'Azad Jammu & Kashmir (AJK)',
        cities: [
          'Muzaffarabad',
          'Mirpur',
          'Rawalakot',
          'Kotli',
          'Bagh',
          'Bhimber',
          'Pallandri (Sudhnuti)',
          'Athmuqam (Neelum)',
          'Hattian Bala',
          'Forward Kahuta (Haveli)',
          'Dadyal',
          'Chakswari',
          'Islamgarh',
          'Hajira',
          'Abbaspur',
          'Sehnsa',
          'Nakyal',
          'Charhoi',
          'Barnala',
          'Samahni',
          'Garhi Dupatta',
        ],
      },
      {
        name: 'Gilgit-Baltistan (GB)',
        cities: [
          'Gilgit',
          'Skardu',
          'Chilas (Diamer)',
          'Hunza (Karimabad)',
          'Nagar',
          'Gahkuch (Ghizer)',
          'Astore',
          'Khaplu (Ghanche)',
          'Shigar',
          'Kharmang',
          'Darel',
          'Tangir',
          'Sost',
          'Aliabad',
          'Juglot',
          'Danyor',
          'Gulmit',
          'Yasin',
        ],
      },
    ],
  },
  {
    code: 'US',
    name: 'United States',
    flag: '🇺🇸',
    provinceLabel: 'State',
    provinces: [
      { name: 'California', cities: ['Los Angeles', 'San Francisco', 'San Diego', 'San Jose', 'Sacramento', 'Fresno', 'Oakland', 'Long Beach', 'Anaheim', 'Irvine'] },
      { name: 'New York', cities: ['New York City', 'Buffalo', 'Rochester', 'Yonkers', 'Syracuse', 'Albany'] },
      { name: 'Texas', cities: ['Houston', 'Dallas', 'Austin', 'San Antonio', 'Fort Worth', 'El Paso', 'Plano', 'Arlington'] },
      { name: 'Florida', cities: ['Miami', 'Orlando', 'Tampa', 'Jacksonville', 'Fort Lauderdale', 'St. Petersburg', 'Tallahassee'] },
      { name: 'Illinois', cities: ['Chicago', 'Aurora', 'Naperville', 'Joliet', 'Rockford', 'Springfield'] },
      { name: 'Washington', cities: ['Seattle', 'Spokane', 'Tacoma', 'Bellevue', 'Vancouver', 'Everett'] },
      { name: 'New Jersey', cities: ['Newark', 'Jersey City', 'Paterson', 'Elizabeth', 'Edison', 'Trenton'] },
      { name: 'Massachusetts', cities: ['Boston', 'Worcester', 'Springfield', 'Cambridge', 'Lowell'] },
      { name: 'Georgia', cities: ['Atlanta', 'Augusta', 'Columbus', 'Savannah', 'Macon'] },
      { name: 'Virginia', cities: ['Virginia Beach', 'Norfolk', 'Richmond', 'Arlington', 'Alexandria', 'Fairfax'] },
      { name: 'Pennsylvania', cities: ['Philadelphia', 'Pittsburgh', 'Allentown', 'Erie', 'Harrisburg'] },
      { name: 'Arizona', cities: ['Phoenix', 'Tucson', 'Mesa', 'Chandler', 'Scottsdale'] },
      { name: 'Michigan', cities: ['Detroit', 'Grand Rapids', 'Ann Arbor', 'Warren', 'Lansing'] },
      { name: 'Other US State', cities: ['Denver', 'Las Vegas', 'Charlotte', 'Nashville', 'Columbus', 'Indianapolis', 'Minneapolis', 'Portland', 'Baltimore', 'Salt Lake City'] },
    ],
  },
  {
    code: 'AE',
    name: 'United Arab Emirates',
    flag: '🇦🇪',
    provinceLabel: 'Emirate',
    provinces: [
      { name: 'Dubai', cities: ['Dubai', 'Deira', 'Bur Dubai', 'Jumeirah', 'Dubai Marina', 'Al Barsha', 'Jebel Ali', 'Al Quoz'] },
      { name: 'Abu Dhabi', cities: ['Abu Dhabi', 'Al Ain', 'Madinat Zayed', 'Ruwais', 'Musaffah', 'Khalifa City'] },
      { name: 'Sharjah', cities: ['Sharjah', 'Khor Fakkan', 'Kalba', 'Al Dhaid', 'Dibba Al-Hisn'] },
      { name: 'Ajman', cities: ['Ajman', 'Masfout', 'Manama'] },
      { name: 'Ras Al Khaimah', cities: ['Ras Al Khaimah', 'Al Jazirah Al Hamra', 'Digdaga'] },
      { name: 'Fujairah', cities: ['Fujairah', 'Dibba Al-Fujairah', 'Masafi'] },
      { name: 'Umm Al Quwain', cities: ['Umm Al Quwain', 'Falaj Al Mualla'] },
    ],
  },
  {
    code: 'GB',
    name: 'United Kingdom',
    flag: '🇬🇧',
    provinceLabel: 'Country / Region',
    provinces: [
      { name: 'England', cities: ['London', 'Birmingham', 'Manchester', 'Leeds', 'Liverpool', 'Sheffield', 'Bristol', 'Newcastle', 'Nottingham', 'Leicester', 'Bradford', 'Coventry', 'Southampton', 'Reading', 'Oxford', 'Cambridge', 'Brighton'] },
      { name: 'Scotland', cities: ['Edinburgh', 'Glasgow', 'Aberdeen', 'Dundee', 'Inverness', 'Stirling', 'Perth'] },
      { name: 'Wales', cities: ['Cardiff', 'Swansea', 'Newport', 'Wrexham', 'Bangor'] },
      { name: 'Northern Ireland', cities: ['Belfast', 'Derry (Londonderry)', 'Lisburn', 'Newry', 'Armagh'] },
    ],
  },
  {
    code: 'SA',
    name: 'Saudi Arabia',
    flag: '🇸🇦',
    provinceLabel: 'Province',
    provinces: [
      { name: 'Riyadh Province', cities: ['Riyadh', 'Al-Kharj', 'Al Majmaah', 'Al Zulfi', 'Dawadmi', 'Wadi ad-Dawasir'] },
      { name: 'Makkah Province', cities: ['Makkah', 'Jeddah', 'Taif', 'Rabigh', 'Al Qunfudhah'] },
      { name: 'Madinah Province', cities: ['Madinah', 'Yanbu', 'Al Ula', 'Badr'] },
      { name: 'Eastern Province', cities: ['Dammam', 'Khobar', 'Dhahran', 'Jubail', 'Al-Ahsa (Hofuf)', 'Qatif', 'Hafr Al-Batin'] },
      { name: 'Asir Province', cities: ['Abha', 'Khamis Mushait', 'Bisha', 'Mahayil'] },
      { name: 'Qassim & Northern Regions', cities: ['Buraidah', 'Unaizah', 'Tabuk', 'Hail', 'Jazan', 'Najran', 'Sakaka', 'Arar', 'Al Bahah'] },
    ],
  },
  {
    code: 'QA',
    name: 'Qatar',
    flag: '🇶🇦',
    cities: ['Doha', 'Al Wakrah', 'Al Khor', 'Al Rayyan', 'Lusail', 'Dukhan', 'Mesaieed', 'Umm Salal', 'Madinat ash Shamal'],
  },
  {
    code: 'IN',
    name: 'India',
    flag: '🇮🇳',
    provinceLabel: 'State / Territory',
    provinces: [
      { name: 'Maharashtra', cities: ['Mumbai', 'Pune', 'Nagpur', 'Nashik', 'Thane', 'Aurangabad', 'Navi Mumbai'] },
      { name: 'Delhi NCR', cities: ['New Delhi', 'Delhi', 'Noida', 'Gurugram', 'Faridabad', 'Ghaziabad'] },
      { name: 'Karnataka', cities: ['Bengaluru', 'Mysuru', 'Mangaluru', 'Hubballi', 'Belagavi'] },
      { name: 'Tamil Nadu', cities: ['Chennai', 'Coimbatore', 'Madurai', 'Tiruchirappalli', 'Salem'] },
      { name: 'Telangana & Andhra Pradesh', cities: ['Hyderabad', 'Visakhapatnam', 'Vijayawada', 'Warangal', 'Tirupati'] },
      { name: 'Gujarat', cities: ['Ahmedabad', 'Surat', 'Vadodara', 'Rajkot', 'Gandhinagar'] },
      { name: 'West Bengal', cities: ['Kolkata', 'Howrah', 'Siliguri', 'Durgapur', 'Asansol'] },
      { name: 'Uttar Pradesh & Punjab', cities: ['Lucknow', 'Kanpur', 'Varanasi', 'Agra', 'Chandigarh', 'Ludhiana', 'Amritsar', 'Jalandhar'] },
      { name: 'Rajasthan & Kerala', cities: ['Jaipur', 'Jodhpur', 'Udaipur', 'Kochi', 'Thiruvananthapuram', 'Kozhikode'] },
    ],
  },
  {
    code: 'CN',
    name: 'China',
    flag: '🇨🇳',
    provinceLabel: 'Province / Municipality',
    provinces: [
      { name: 'Beijing & Tianjin', cities: ['Beijing', 'Tianjin'] },
      { name: 'Shanghai & East China', cities: ['Shanghai', 'Hangzhou', 'Nanjing', 'Suzhou', 'Ningbo', 'Hefei', 'Fuzhou', 'Xiamen', 'Jinan', 'Qingdao'] },
      { name: 'Guangdong & South China', cities: ['Guangzhou', 'Shenzhen', 'Dongguan', 'Foshan', 'Zhuhai', 'Zhongshan', 'Nanning', 'Haikou'] },
      { name: 'Central, West & North China', cities: ['Chengdu', 'Chongqing', 'Wuhan', 'Xi’an', 'Zhengzhou', 'Changsha', 'Shenyang', 'Harbin', 'Dalian', 'Kunming', 'Urumqi'] },
    ],
  },
  {
    code: 'JP',
    name: 'Japan',
    flag: '🇯🇵',
    cities: ['Tokyo', 'Osaka', 'Yokohama', 'Nagoya', 'Sapporo', 'Fukuoka', 'Kobe', 'Kyoto', 'Kawasaki', 'Saitama', 'Hiroshima', 'Sendai', 'Chiba', 'Kitakyushu', 'Niigata', 'Hamamatsu', 'Kumamoto', 'Okayama'],
  },
  {
    code: 'KR',
    name: 'South Korea',
    flag: '🇰🇷',
    cities: ['Seoul', 'Busan', 'Incheon', 'Daegu', 'Daejeon', 'Gwangju', 'Suwon', 'Ulsan', 'Changwon', 'Goyang', 'Yongin', 'Seongnam', 'Cheongju', 'Jeonju', 'Cheonan', 'Jeju City'],
  },
  {
    code: 'TR',
    name: 'Turkey',
    flag: '🇹🇷',
    provinceLabel: 'Region',
    provinces: [
      { name: 'Marmara', cities: ['Istanbul', 'Bursa', 'Kocaeli (Izmit)', 'Sakarya', 'Tekirdag', 'Balikesir', 'Edirne', 'Canakkale'] },
      { name: 'Central Anatolia', cities: ['Ankara', 'Konya', 'Kayseri', 'Eskisehir', 'Sivas', 'Aksaray'] },
      { name: 'Aegean & Mediterranean', cities: ['Izmir', 'Antalya', 'Adana', 'Mersin', 'Denizli', 'Mugla', 'Bodrum', 'Aydin', 'Manisa', 'Hatay'] },
      { name: 'Black Sea & Eastern Anatolia', cities: ['Gaziantep', 'Sanliurfa', 'Diyarbakir', 'Samsun', 'Trabzon', 'Malatya', 'Erzurum', 'Van', 'Kahramanmaras'] },
    ],
  },
  {
    code: 'DE',
    name: 'Germany',
    flag: '🇩🇪',
    provinceLabel: 'State',
    provinces: [
      { name: 'Berlin & Brandenburg', cities: ['Berlin', 'Potsdam', 'Cottbus'] },
      { name: 'Bavaria', cities: ['Munich', 'Nuremberg', 'Augsburg', 'Regensburg', 'Würzburg'] },
      { name: 'North Rhine-Westphalia', cities: ['Cologne', 'Düsseldorf', 'Dortmund', 'Essen', 'Bonn', 'Münster', 'Bochum'] },
      { name: 'Baden-Württemberg & Hesse', cities: ['Frankfurt', 'Stuttgart', 'Karlsruhe', 'Mannheim', 'Wiesbaden', 'Freiburg', 'Heidelberg'] },
      { name: 'Northern & Eastern Germany', cities: ['Hamburg', 'Bremen', 'Hanover', 'Leipzig', 'Dresden', 'Kiel', 'Rostock'] },
    ],
  },
  {
    code: 'FR',
    name: 'France',
    flag: '🇫🇷',
    cities: ['Paris', 'Marseille', 'Lyon', 'Toulouse', 'Nice', 'Nantes', 'Montpellier', 'Strasbourg', 'Bordeaux', 'Lille', 'Rennes', 'Reims', 'Toulon', 'Saint-Étienne', 'Le Havre', 'Grenoble', 'Dijon'],
  },
  {
    code: 'ES',
    name: 'Spain',
    flag: '🇪🇸',
    cities: ['Madrid', 'Barcelona', 'Valencia', 'Seville', 'Zaragoza', 'Málaga', 'Murcia', 'Palma', 'Las Palmas', 'Bilbao', 'Alicante', 'Córdoba', 'Valladolid', 'Vigo', 'Granada'],
  },
  {
    code: 'IT',
    name: 'Italy',
    flag: '🇮🇹',
    cities: ['Rome', 'Milan', 'Naples', 'Turin', 'Palermo', 'Genoa', 'Bologna', 'Florence', 'Bari', 'Catania', 'Venice', 'Verona', 'Messina', 'Padua', 'Trieste', 'Brescia'],
  },
  {
    code: 'NL',
    name: 'Netherlands',
    flag: '🇳🇱',
    cities: ['Amsterdam', 'Rotterdam', 'The Hague', 'Utrecht', 'Eindhoven', 'Groningen', 'Tilburg', 'Almere', 'Breda', 'Nijmegen', 'Haarlem', 'Arnhem', 'Enschede'],
  },
  {
    code: 'CA',
    name: 'Canada',
    flag: '🇨🇦',
    provinceLabel: 'Province',
    provinces: [
      { name: 'Ontario', cities: ['Toronto', 'Ottawa', 'Mississauga', 'Brampton', 'Hamilton', 'London', 'Markham', 'Vaughan', 'Kitchener', 'Windsor'] },
      { name: 'Quebec', cities: ['Montreal', 'Quebec City', 'Laval', 'Gatineau', 'Longueuil', 'Sherbrooke'] },
      { name: 'British Columbia', cities: ['Vancouver', 'Surrey', 'Burnaby', 'Richmond', 'Victoria', 'Kelowna', 'Abbotsford'] },
      { name: 'Alberta', cities: ['Calgary', 'Edmonton', 'Red Deer', 'Lethbridge', 'St. Albert'] },
      { name: 'Manitoba, Saskatchewan & Atlantic', cities: ['Winnipeg', 'Saskatoon', 'Regina', 'Halifax', 'Moncton', 'St. John’s', 'Fredericton'] },
    ],
  },
  {
    code: 'AU',
    name: 'Australia',
    flag: '🇦🇺',
    provinceLabel: 'State / Territory',
    provinces: [
      { name: 'New South Wales', cities: ['Sydney', 'Newcastle', 'Wollongong', 'Central Coast', 'Parramatta'] },
      { name: 'Victoria', cities: ['Melbourne', 'Geelong', 'Ballarat', 'Bendigo'] },
      { name: 'Queensland', cities: ['Brisbane', 'Gold Coast', 'Sunshine Coast', 'Townsville', 'Cairns'] },
      { name: 'Western & South Australia', cities: ['Perth', 'Adelaide', 'Fremantle', 'Mandurah', 'Bunbury'] },
      { name: 'ACT, Tasmania & NT', cities: ['Canberra', 'Hobart', 'Launceston', 'Darwin'] },
    ],
  },
  {
    code: 'NZ',
    name: 'New Zealand',
    flag: '🇳🇿',
    cities: ['Auckland', 'Wellington', 'Christchurch', 'Hamilton', 'Tauranga', 'Lower Hutt', 'Dunedin', 'Palmerston North', 'Napier', 'Rotorua', 'Nelson', 'Queenstown'],
  },
  {
    code: 'CH',
    name: 'Switzerland',
    flag: '🇨🇭',
    cities: ['Zurich', 'Geneva', 'Basel', 'Lausanne', 'Bern', 'Winterthur', 'Lucerne', 'St. Gallen', 'Lugano', 'Biel/Bienne', 'Thun', 'Fribourg'],
  },
  {
    code: 'BR',
    name: 'Brazil',
    flag: '🇧🇷',
    cities: ['São Paulo', 'Rio de Janeiro', 'Brasília', 'Salvador', 'Fortaleza', 'Belo Horizonte', 'Manaus', 'Curitiba', 'Recife', 'Goiânia', 'Belém', 'Porto Alegre', 'Campinas', 'Florianópolis'],
  },
  {
    code: 'RU',
    name: 'Russia',
    flag: '🇷🇺',
    cities: ['Moscow', 'Saint Petersburg', 'Novosibirsk', 'Yekaterinburg', 'Kazan', 'Nizhny Novgorod', 'Chelyabinsk', 'Samara', 'Omsk', 'Rostov-on-Don', 'Ufa', 'Krasnoyarsk', 'Voronezh', 'Perm', 'Volgograd', 'Krasnodar'],
  },
  {
    code: 'ID',
    name: 'Indonesia',
    flag: '🇮🇩',
    cities: ['Jakarta', 'Surabaya', 'Bandung', 'Bekasi', 'Medan', 'Tangerang', 'Depok', 'Semarang', 'Palembang', 'Makassar', 'Batam', 'Bogor', 'Denpasar', 'Yogyakarta', 'Malang'],
  },
  {
    code: 'MY',
    name: 'Malaysia',
    flag: '🇲🇾',
    provinceLabel: 'State / Territory',
    provinces: [
      { name: 'Kuala Lumpur & Selangor', cities: ['Kuala Lumpur', 'Shah Alam', 'Petaling Jaya', 'Subang Jaya', 'Klang', 'Putrajaya', 'Kajang', 'Ampang'] },
      { name: 'Penang & Northern States', cities: ['George Town', 'Butterworth', 'Ipoh', 'Alor Setar', 'Sungai Petani', 'Taiping'] },
      { name: 'Johor & Southern States', cities: ['Johor Bahru', 'Iskandar Puteri', 'Batu Pahat', 'Malacca City', 'Seremban'] },
      { name: 'Sabah, Sarawak & East Coast', cities: ['Kota Kinabalu', 'Kuching', 'Miri', 'Sibu', 'Kuantan', 'Kota Bharu', 'Kuala Terengganu'] },
    ],
  },
  {
    code: 'TH',
    name: 'Thailand',
    flag: '🇹🇭',
    cities: ['Bangkok', 'Nonthaburi', 'Pak Kret', 'Hat Yai', 'Chiang Mai', 'Nakhon Ratchasima', 'Udon Thani', 'Khon Kaen', 'Pattaya', 'Phuket', 'Surat Thani', 'Chiang Rai', 'Hua Hin'],
  },
  {
    code: 'VN',
    name: 'Vietnam',
    flag: '🇻🇳',
    cities: ['Ho Chi Minh City', 'Hanoi', 'Da Nang', 'Hai Phong', 'Can Tho', 'Bien Hoa', 'Nha Trang', 'Hue', 'Vung Tau', 'Da Lat', 'Quy Nhon'],
  },
  {
    code: 'BD',
    name: 'Bangladesh',
    flag: '🇧🇩',
    provinceLabel: 'Division',
    provinces: [
      { name: 'Dhaka Division', cities: ['Dhaka', 'Gazipur', 'Narayanganj', 'Tangail', 'Faridpur', 'Narsingdi', 'Manikganj'] },
      { name: 'Chattogram Division', cities: ['Chattogram', 'Cumilla', 'Cox’s Bazar', 'Brahmanbaria', 'Feni', 'Noakhali', 'Chandpur'] },
      { name: 'Sylhet & Mymensingh', cities: ['Sylhet', 'Moulvibazar', 'Habiganj', 'Mymensingh', 'Jamalpur', 'Sherpur'] },
      { name: 'Rajshahi, Khulna, Barishal & Rangpur', cities: ['Rajshahi', 'Bogura', 'Pabna', 'Khulna', 'Jashore', 'Kushtia', 'Barishal', 'Rangpur', 'Dinajpur'] },
    ],
  },
  {
    code: 'PH',
    name: 'Philippines',
    flag: '🇵🇭',
    cities: ['Manila', 'Quezon City', 'Davao City', 'Caloocan', 'Cebu City', 'Zamboanga City', 'Taguig', 'Antipolo', 'Pasig', 'Cagayan de Oro', 'Makati', 'Iloilo City', 'Baguio', 'Bacolod'],
  },
  {
    code: 'SE',
    name: 'Sweden',
    flag: '🇸🇪',
    cities: ['Stockholm', 'Gothenburg', 'Malmö', 'Uppsala', 'Västerås', 'Örebro', 'Linköping', 'Helsingborg', 'Jönköping', 'Norrköping', 'Lund', 'Umeå'],
  },
  {
    code: 'NO',
    name: 'Norway',
    flag: '🇳🇴',
    cities: ['Oslo', 'Bergen', 'Trondheim', 'Stavanger', 'Drammen', 'Fredrikstad', 'Kristiansand', 'Sandnes', 'Tromsø', 'Sarpsborg', 'Bodø', 'Ålesund'],
  },
];

export const OTHER_LOCATION_OPTION = '__OTHER__';

export function findCountryDataExact(countryNameOrCode: string): CountryLocationData | undefined {
  const normalized = (countryNameOrCode || '').trim().toLowerCase();
  if (!normalized) return undefined;
  return TOP_30_COUNTRIES.find(
    (c) => c.name.toLowerCase() === normalized || c.code.toLowerCase() === normalized,
  );
}

export function findCountryData(countryName: string): CountryLocationData {
  return findCountryDataExact(countryName) || TOP_30_COUNTRIES[0];
}

export function getProvincesForCountry(countryName: string): ProvinceOrState[] {
  return findCountryDataExact(countryName)?.provinces || [];
}

export function getCitiesForCountryAndProvince(countryName: string, provinceName: string): string[] {
  const country = findCountryDataExact(countryName);
  if (!country) return [];
  if (country.provinces && country.provinces.length > 0) {
    const matchedProv =
      country.provinces.find((p) => p.name === provinceName) || country.provinces[0];
    return matchedProv?.cities || [];
  }
  return country.cities || [];
}

export function getCountryPhonePlaceholder(countryNameOrCode: string): string {
  const code = findCountryDataExact(countryNameOrCode)?.code || (countryNameOrCode || '').trim().toUpperCase();
  const map: Record<string, string> = {
    PK: '03XX-XXXXXXX (e.g. 0300-1234567)',
    US: '+1 (212) 209-2834',
    CA: '+1 (416) 204-0192',
    GB: '+44 7700 900077',
    AE: '+971 50 123 4567',
    SA: '+966 5X XXX XXXX',
    QA: '+974 3XXX XXXX',
    IN: '+91 98XXX XXXXX',
    CN: '+86 13X XXXX XXXX',
    JP: '+81 90-XXXX-XXXX',
    KR: '+82 10-XXXX-XXXX',
    TR: '+90 5XX XXX XX XX',
    DE: '+49 151 XXXXXXXX',
    FR: '+33 6 XX XX XX XX',
    ES: '+34 6XX XXX XXX',
    IT: '+39 3XX XXX XXXX',
    NL: '+31 6 XXXXXXXX',
    AU: '+61 4XX XXX XXX',
    NZ: '+64 21 XXX XXXX',
    CH: '+41 79 XXX XX XX',
    BR: '+55 11 9XXXX-XXXX',
    RU: '+7 9XX XXX-XX-XX',
    ID: '+62 8XX-XXXX-XXXX',
    MY: '+60 1X-XXX XXXX',
    TH: '+66 8X XXX XXXX',
    VN: '+84 9X XXX XXXX',
    BD: '+880 1XXX-XXXXXX',
    PH: '+63 9XX XXX XXXX',
    SE: '+46 70 XXX XX XX',
    NO: '+47 4XX XX XXX',
  };
  return map[code] || '+[Country Code] Phone Number';
}

export function getCountryPostalPlaceholder(countryNameOrCode: string): string {
  const code = findCountryDataExact(countryNameOrCode)?.code || (countryNameOrCode || '').trim().toUpperCase();
  const map: Record<string, string> = {
    PK: 'e.g. 44000',
    US: 'e.g. 10001',
    CA: 'e.g. M5V 2T6',
    GB: 'e.g. SW1A 1AA',
    AE: 'e.g. 00000 / PO Box',
    SA: 'e.g. 11564',
    IN: 'e.g. 110001',
    DE: 'e.g. 10115',
    FR: 'e.g. 75001',
    ES: 'e.g. 28001',
    IT: 'e.g. 00118',
    AU: 'e.g. 2000',
    JP: 'e.g. 100-0001',
    CN: 'e.g. 100000',
    TR: 'e.g. 34000',
    BR: 'e.g. 01310-100',
  };
  return map[code] || 'Postal / ZIP Code';
}

export function getCountryAddressPlaceholder(countryNameOrCode: string): string {
  const code = findCountryDataExact(countryNameOrCode)?.code || (countryNameOrCode || '').trim().toUpperCase();
  if (code === 'PK') return 'House / Flat #, Street, Sector / Town, Landmark';
  if (code === 'AE' || code === 'SA' || code === 'QA') return 'Building, Apartment / Villa, Street, District / PO Box';
  if (code === 'GB') return 'House Name / Number, Street, Locality';
  return 'Street Address, Apartment / Suite / Unit, District';
}

export function getCountryIdMeta(countryNameOrCode: string): {
  fieldLabel: string;
  placeholder: string;
  frontLabel: string;
  backLabel: string;
} {
  const code = findCountryDataExact(countryNameOrCode)?.code || (countryNameOrCode || '').trim().toUpperCase();
  if (code === 'PK') {
    return {
      fieldLabel: 'CNIC / National ID Number',
      placeholder: 'XXXXX-XXXXXXX-X',
      frontLabel: 'CNIC / ID Front Photo',
      backLabel: 'CNIC / ID Back Photo',
    };
  }
  return {
    fieldLabel: 'Government ID / Passport Number',
    placeholder: 'National ID, Driver License, or Passport #',
    frontLabel: 'ID / Passport Front Photo',
    backLabel: 'ID / Passport Back Photo (Optional)',
  };
}

export function getCountryIbanPlaceholder(countryNameOrCode: string): string {
  const code = findCountryDataExact(countryNameOrCode)?.code || (countryNameOrCode || '').trim().toUpperCase();
  if (code === 'PK') return 'PKXX XXXX XXXX XXXX XXXX';
  if (code === 'US') return 'Account # & Routing (ACH / Wire)';
  if (code === 'GB') return 'Sort Code & Account # / GB IBAN';
  if (code === 'AE') return 'AEXX XXXX XXXX XXXX XXXX XXX';
  if (code === 'SA') return 'SAXX XXXX XXXX XXXX XXXX XXXX';
  if (code === 'IN') return 'Account # & IFSC Code';
  return 'IBAN / Account Number / SWIFT';
}

export function formatLocationLine(parts: {
  address?: string;
  city?: string;
  province?: string;
  postalCode?: string;
  country?: string;
}): string {
  const cityState = [parts.city, parts.province].filter((v) => v && v.trim()).join(', ');
  return [parts.address, cityState, parts.postalCode, parts.country]
    .map((v) => (v || '').trim())
    .filter(Boolean)
    .join(', ');
}

