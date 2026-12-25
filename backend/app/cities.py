from __future__ import annotations
"""Major Indian cities with coordinates + search (mirrors src/lib/cities.ts)."""

import re

CITIES = [
    {"name": "Delhi", "state": "Delhi", "lat": 28.6139, "lng": 77.209, "pin": "110001"},
    {"name": "Mumbai", "state": "Maharashtra", "lat": 19.076, "lng": 72.8777, "pin": "400001"},
    {"name": "Bengaluru", "state": "Karnataka", "lat": 12.9716, "lng": 77.5946, "pin": "560001"},
    {"name": "Chennai", "state": "Tamil Nadu", "lat": 13.0827, "lng": 80.2707, "pin": "600001"},
    {"name": "Hyderabad", "state": "Telangana", "lat": 17.385, "lng": 78.4867, "pin": "500001"},
    {"name": "Kolkata", "state": "West Bengal", "lat": 22.5726, "lng": 88.3639, "pin": "700001"},
    {"name": "Pune", "state": "Maharashtra", "lat": 18.5204, "lng": 73.8567, "pin": "411001"},
    {"name": "Ahmedabad", "state": "Gujarat", "lat": 23.0225, "lng": 72.5714, "pin": "380001"},
    {"name": "Jaipur", "state": "Rajasthan", "lat": 26.9124, "lng": 75.7873, "pin": "302001"},
    {"name": "Lucknow", "state": "Uttar Pradesh", "lat": 26.8467, "lng": 80.9462, "pin": "226001"},
    {"name": "Kochi", "state": "Kerala", "lat": 9.9312, "lng": 76.2673, "pin": "682001"},
    {"name": "Coimbatore", "state": "Tamil Nadu", "lat": 11.0168, "lng": 76.9558, "pin": "641001"},
    {"name": "Indore", "state": "Madhya Pradesh", "lat": 22.7196, "lng": 75.8577, "pin": "452001"},
    {"name": "Surat", "state": "Gujarat", "lat": 21.1702, "lng": 72.8311, "pin": "395001"},
    {"name": "Nagpur", "state": "Maharashtra", "lat": 21.1458, "lng": 79.0882, "pin": "440001"},
    {"name": "Patna", "state": "Bihar", "lat": 25.5941, "lng": 85.1376, "pin": "800001"},
    {"name": "Bhopal", "state": "Madhya Pradesh", "lat": 23.2599, "lng": 77.4126, "pin": "462001"},
    {"name": "Visakhapatnam", "state": "Andhra Pradesh", "lat": 17.6868, "lng": 83.2185, "pin": "530001"},
    {"name": "Chandigarh", "state": "Chandigarh", "lat": 30.7333, "lng": 76.7794, "pin": "160017"},
    {"name": "Guwahati", "state": "Assam", "lat": 26.1445, "lng": 91.7362, "pin": "781001"},
    {"name": "Bhubaneswar", "state": "Odisha", "lat": 20.2961, "lng": 85.8245, "pin": "751001"},
    {"name": "Thiruvananthapuram", "state": "Kerala", "lat": 8.5241, "lng": 76.9366, "pin": "695001"},
    {"name": "Madurai", "state": "Tamil Nadu", "lat": 9.9252, "lng": 78.1198, "pin": "625001"},
    {"name": "Mysuru", "state": "Karnataka", "lat": 12.2958, "lng": 76.6394, "pin": "570001"},
    {"name": "Vijayawada", "state": "Andhra Pradesh", "lat": 16.5062, "lng": 80.648, "pin": "520001"},
    {"name": "Kanpur", "state": "Uttar Pradesh", "lat": 26.4499, "lng": 80.3319, "pin": "208001"},
    {"name": "Vadodara", "state": "Gujarat", "lat": 22.3072, "lng": 73.1812, "pin": "390001"},
    {"name": "Rajkot", "state": "Gujarat", "lat": 22.3039, "lng": 70.8022, "pin": "360001"},
    {"name": "Nashik", "state": "Maharashtra", "lat": 19.9975, "lng": 73.7898, "pin": "422001"},
    {"name": "Agra", "state": "Uttar Pradesh", "lat": 27.1767, "lng": 78.0081, "pin": "282001"},
    {"name": "Varanasi", "state": "Uttar Pradesh", "lat": 25.3176, "lng": 82.9739, "pin": "221001"},
    {"name": "Ludhiana", "state": "Punjab", "lat": 30.901, "lng": 75.8573, "pin": "141001"},
    {"name": "Amritsar", "state": "Punjab", "lat": 31.634, "lng": 74.8723, "pin": "143001"},
    {"name": "Dehradun", "state": "Uttarakhand", "lat": 30.3165, "lng": 78.0322, "pin": "248001"},
    {"name": "Ranchi", "state": "Jharkhand", "lat": 23.3441, "lng": 85.3096, "pin": "834001"},
    {"name": "Raipur", "state": "Chhattisgarh", "lat": 21.2514, "lng": 81.6296, "pin": "492001"},
    {"name": "Gurugram", "state": "Haryana", "lat": 28.4595, "lng": 77.0266, "pin": "122001"},
    {"name": "Noida", "state": "Uttar Pradesh", "lat": 28.5355, "lng": 77.391, "pin": "201301"},
    {"name": "Mangaluru", "state": "Karnataka", "lat": 12.9141, "lng": 74.856, "pin": "575001"},
    {"name": "Hubballi", "state": "Karnataka", "lat": 15.3647, "lng": 75.124, "pin": "580020"},
    {"name": "Guntur", "state": "Andhra Pradesh", "lat": 16.3067, "lng": 80.4365, "pin": "522001"},
    {"name": "Nellore", "state": "Andhra Pradesh", "lat": 14.4426, "lng": 79.9865, "pin": "524001"},
    {"name": "Tirupati", "state": "Andhra Pradesh", "lat": 13.6288, "lng": 79.4192, "pin": "517501"},
    {"name": "Kurnool", "state": "Andhra Pradesh", "lat": 15.8281, "lng": 78.0373, "pin": "518001"},
    {"name": "Rajahmundry", "state": "Andhra Pradesh", "lat": 17.0005, "lng": 81.804, "pin": "533101"},
    {"name": "Kakinada", "state": "Andhra Pradesh", "lat": 16.9891, "lng": 82.2475, "pin": "533001"},
    {"name": "Anantapur", "state": "Andhra Pradesh", "lat": 14.6819, "lng": 77.6006, "pin": "515001"},
    {"name": "Kadapa", "state": "Andhra Pradesh", "lat": 14.4673, "lng": 78.8242, "pin": "516001"},
    {"name": "Eluru", "state": "Andhra Pradesh", "lat": 16.7107, "lng": 81.0952, "pin": "534001"},
    {"name": "Ongole", "state": "Andhra Pradesh", "lat": 15.5057, "lng": 80.0499, "pin": "523001"},
    {"name": "Warangal", "state": "Telangana", "lat": 17.9689, "lng": 79.5941, "pin": "506002"},
    {"name": "Nizamabad", "state": "Telangana", "lat": 18.6725, "lng": 78.0941, "pin": "503001"},
    {"name": "Karimnagar", "state": "Telangana", "lat": 18.4386, "lng": 79.1288, "pin": "505001"},
    {"name": "Khammam", "state": "Telangana", "lat": 17.2473, "lng": 80.1514, "pin": "507001"},
    {"name": "Mahbubnagar", "state": "Telangana", "lat": 16.7488, "lng": 77.9853, "pin": "509001"},
    {"name": "Nalgonda", "state": "Telangana", "lat": 17.0575, "lng": 79.2671, "pin": "508001"},
    {"name": "Adilabad", "state": "Telangana", "lat": 19.6641, "lng": 78.532, "pin": "504001"},
    {"name": "Siddipet", "state": "Telangana", "lat": 18.1018, "lng": 78.852, "pin": "502103"},
    {"name": "Tiruchirappalli", "state": "Tamil Nadu", "lat": 10.7905, "lng": 78.7047, "pin": "620001"},
    {"name": "Salem", "state": "Tamil Nadu", "lat": 11.6643, "lng": 78.146, "pin": "636001"},
    {"name": "Tirunelveli", "state": "Tamil Nadu", "lat": 8.7139, "lng": 77.7567, "pin": "627001"},
    {"name": "Vellore", "state": "Tamil Nadu", "lat": 12.9165, "lng": 79.1325, "pin": "632001"},
    {"name": "Erode", "state": "Tamil Nadu", "lat": 11.341, "lng": 77.7172, "pin": "638001"},
    {"name": "Thoothukudi", "state": "Tamil Nadu", "lat": 8.7642, "lng": 78.1348, "pin": "628001"},
    {"name": "Dindigul", "state": "Tamil Nadu", "lat": 10.3673, "lng": 77.9803, "pin": "624001"},
    {"name": "Thanjavur", "state": "Tamil Nadu", "lat": 10.787, "lng": 79.1378, "pin": "613001"},
    {"name": "Tiruppur", "state": "Tamil Nadu", "lat": 11.1085, "lng": 77.3411, "pin": "641604"},
    {"name": "Nagercoil", "state": "Tamil Nadu", "lat": 8.1833, "lng": 77.4119, "pin": "629001"},
    {"name": "Puducherry", "state": "Puducherry", "lat": 11.9416, "lng": 79.8083, "pin": "605001"},
    {"name": "Kozhikode", "state": "Kerala", "lat": 11.2588, "lng": 75.7804, "pin": "673001"},
    {"name": "Thrissur", "state": "Kerala", "lat": 10.5276, "lng": 76.2144, "pin": "680001"},
    {"name": "Kollam", "state": "Kerala", "lat": 8.8932, "lng": 76.6141, "pin": "691001"},
    {"name": "Kannur", "state": "Kerala", "lat": 11.8745, "lng": 75.3704, "pin": "670001"},
    {"name": "Palakkad", "state": "Kerala", "lat": 10.7867, "lng": 76.6548, "pin": "678001"},
    {"name": "Alappuzha", "state": "Kerala", "lat": 9.4981, "lng": 76.3388, "pin": "688001"},
    {"name": "Kottayam", "state": "Kerala", "lat": 9.5916, "lng": 76.5222, "pin": "686001"},
    {"name": "Malappuram", "state": "Kerala", "lat": 11.051, "lng": 76.0711, "pin": "676505"},
    {"name": "Belagavi", "state": "Karnataka", "lat": 15.8497, "lng": 74.4977, "pin": "590001"},
    {"name": "Kalaburagi", "state": "Karnataka", "lat": 17.3297, "lng": 76.8343, "pin": "585101"},
    {"name": "Davanagere", "state": "Karnataka", "lat": 14.4644, "lng": 75.9218, "pin": "577001"},
    {"name": "Ballari", "state": "Karnataka", "lat": 15.1394, "lng": 76.9214, "pin": "583101"},
    {"name": "Vijayapura", "state": "Karnataka", "lat": 16.8302, "lng": 75.71, "pin": "586101"},
    {"name": "Shivamogga", "state": "Karnataka", "lat": 13.9299, "lng": 75.5681, "pin": "577201"},
    {"name": "Tumakuru", "state": "Karnataka", "lat": 13.3392, "lng": 77.114, "pin": "572101"},
    {"name": "Udupi", "state": "Karnataka", "lat": 13.3409, "lng": 74.7421, "pin": "576101"},
    {"name": "Hassan", "state": "Karnataka", "lat": 13.0033, "lng": 76.1004, "pin": "573201"},
    {"name": "Raichur", "state": "Karnataka", "lat": 16.212, "lng": 77.3439, "pin": "584101"},
    {"name": "Bidar", "state": "Karnataka", "lat": 17.9104, "lng": 77.5199, "pin": "585401"},
    {"name": "Aurangabad", "state": "Maharashtra", "lat": 19.8762, "lng": 75.3433, "pin": "431001"},
    {"name": "Solapur", "state": "Maharashtra", "lat": 17.6599, "lng": 75.9064, "pin": "413001"},
    {"name": "Kolhapur", "state": "Maharashtra", "lat": 16.705, "lng": 74.2433, "pin": "416001"},
    {"name": "Amravati", "state": "Maharashtra", "lat": 20.932, "lng": 77.7523, "pin": "444601"},
    {"name": "Nanded", "state": "Maharashtra", "lat": 19.1383, "lng": 77.321, "pin": "431601"},
    {"name": "Sangli", "state": "Maharashtra", "lat": 16.8524, "lng": 74.5815, "pin": "416416"},
    {"name": "Akola", "state": "Maharashtra", "lat": 20.7002, "lng": 77.0082, "pin": "444001"},
    {"name": "Latur", "state": "Maharashtra", "lat": 18.4088, "lng": 76.5604, "pin": "413512"},
    {"name": "Dhule", "state": "Maharashtra", "lat": 20.9042, "lng": 74.7749, "pin": "424001"},
    {"name": "Jalgaon", "state": "Maharashtra", "lat": 21.0077, "lng": 75.5626, "pin": "425001"},
    {"name": "Ahmednagar", "state": "Maharashtra", "lat": 19.0948, "lng": 74.748, "pin": "414001"},
    {"name": "Ratnagiri", "state": "Maharashtra", "lat": 16.9902, "lng": 73.312, "pin": "415612"},
    {"name": "Bhavnagar", "state": "Gujarat", "lat": 21.7645, "lng": 72.1519, "pin": "364001"},
    {"name": "Jamnagar", "state": "Gujarat", "lat": 22.4707, "lng": 70.0577, "pin": "361001"},
    {"name": "Junagadh", "state": "Gujarat", "lat": 21.5222, "lng": 70.4579, "pin": "362001"},
    {"name": "Gandhinagar", "state": "Gujarat", "lat": 23.2232, "lng": 72.65, "pin": "382010"},
    {"name": "Anand", "state": "Gujarat", "lat": 22.5645, "lng": 72.9289, "pin": "388001"},
    {"name": "Bharuch", "state": "Gujarat", "lat": 21.7051, "lng": 72.9959, "pin": "392001"},
    {"name": "Valsad", "state": "Gujarat", "lat": 20.5992, "lng": 72.9342, "pin": "396001"},
    {"name": "Mehsana", "state": "Gujarat", "lat": 23.588, "lng": 72.3693, "pin": "384001"},
    {"name": "Jabalpur", "state": "Madhya Pradesh", "lat": 23.1815, "lng": 79.9864, "pin": "482001"},
    {"name": "Gwalior", "state": "Madhya Pradesh", "lat": 26.2183, "lng": 78.1828, "pin": "474001"},
    {"name": "Ujjain", "state": "Madhya Pradesh", "lat": 23.1765, "lng": 75.7885, "pin": "456001"},
    {"name": "Sagar", "state": "Madhya Pradesh", "lat": 23.8388, "lng": 78.7378, "pin": "470001"},
    {"name": "Dewas", "state": "Madhya Pradesh", "lat": 22.9676, "lng": 76.0534, "pin": "455001"},
    {"name": "Satna", "state": "Madhya Pradesh", "lat": 24.6005, "lng": 80.8322, "pin": "485001"},
    {"name": "Ratlam", "state": "Madhya Pradesh", "lat": 23.3315, "lng": 75.0367, "pin": "457001"},
    {"name": "Rewa", "state": "Madhya Pradesh", "lat": 24.5362, "lng": 81.3037, "pin": "486001"},
    {"name": "Meerut", "state": "Uttar Pradesh", "lat": 28.9845, "lng": 77.7064, "pin": "250001"},
    {"name": "Prayagraj", "state": "Uttar Pradesh", "lat": 25.4358, "lng": 81.8463, "pin": "211001"},
    {"name": "Bareilly", "state": "Uttar Pradesh", "lat": 28.367, "lng": 79.4304, "pin": "243001"},
    {"name": "Aligarh", "state": "Uttar Pradesh", "lat": 27.8974, "lng": 78.088, "pin": "202001"},
    {"name": "Moradabad", "state": "Uttar Pradesh", "lat": 28.8386, "lng": 78.7733, "pin": "244001"},
    {"name": "Gorakhpur", "state": "Uttar Pradesh", "lat": 26.7606, "lng": 83.3732, "pin": "273001"},
    {"name": "Jhansi", "state": "Uttar Pradesh", "lat": 25.4484, "lng": 78.5685, "pin": "284001"},
    {"name": "Mathura", "state": "Uttar Pradesh", "lat": 27.4924, "lng": 77.6737, "pin": "281001"},
    {"name": "Saharanpur", "state": "Uttar Pradesh", "lat": 29.964, "lng": 77.5552, "pin": "247001"},
    {"name": "Muzaffarnagar", "state": "Uttar Pradesh", "lat": 29.4727, "lng": 77.7085, "pin": "251001"},
    {"name": "Ayodhya", "state": "Uttar Pradesh", "lat": 26.7922, "lng": 82.1998, "pin": "224001"},
    {"name": "Firozabad", "state": "Uttar Pradesh", "lat": 27.1592, "lng": 78.3957, "pin": "283203"},
    {"name": "Jodhpur", "state": "Rajasthan", "lat": 26.2389, "lng": 73.0243, "pin": "342001"},
    {"name": "Kota", "state": "Rajasthan", "lat": 25.2138, "lng": 75.8648, "pin": "324001"},
    {"name": "Bikaner", "state": "Rajasthan", "lat": 28.0229, "lng": 73.3119, "pin": "334001"},
    {"name": "Ajmer", "state": "Rajasthan", "lat": 26.4499, "lng": 74.6399, "pin": "305001"},
    {"name": "Udaipur", "state": "Rajasthan", "lat": 24.5854, "lng": 73.7125, "pin": "313001"},
    {"name": "Alwar", "state": "Rajasthan", "lat": 27.553, "lng": 76.6346, "pin": "301001"},
    {"name": "Bhilwara", "state": "Rajasthan", "lat": 25.3407, "lng": 74.6313, "pin": "311001"},
    {"name": "Sikar", "state": "Rajasthan", "lat": 27.6094, "lng": 75.1399, "pin": "332001"},
    {"name": "Sri Ganganagar", "state": "Rajasthan", "lat": 29.9038, "lng": 73.8772, "pin": "335001"},
    {"name": "Jalandhar", "state": "Punjab", "lat": 31.326, "lng": 75.5762, "pin": "144001"},
    {"name": "Patiala", "state": "Punjab", "lat": 30.3398, "lng": 76.3869, "pin": "147001"},
    {"name": "Bathinda", "state": "Punjab", "lat": 30.211, "lng": 74.9455, "pin": "151001"},
    {"name": "Mohali", "state": "Punjab", "lat": 30.7046, "lng": 76.7179, "pin": "160055"},
    {"name": "Panipat", "state": "Haryana", "lat": 29.3909, "lng": 76.9635, "pin": "132103"},
    {"name": "Karnal", "state": "Haryana", "lat": 29.6857, "lng": 76.9905, "pin": "132001"},
    {"name": "Ambala", "state": "Haryana", "lat": 30.3782, "lng": 76.7767, "pin": "134003"},
    {"name": "Rohtak", "state": "Haryana", "lat": 28.8955, "lng": 76.6066, "pin": "124001"},
    {"name": "Hisar", "state": "Haryana", "lat": 29.1492, "lng": 75.7217, "pin": "125001"},
    {"name": "Shimla", "state": "Himachal Pradesh", "lat": 31.1048, "lng": 77.1734, "pin": "171001"},
    {"name": "Dharamshala", "state": "Himachal Pradesh", "lat": 32.219, "lng": 76.3234, "pin": "176215"},
    {"name": "Jammu", "state": "Jammu and Kashmir", "lat": 32.7266, "lng": 74.857, "pin": "180001"},
    {"name": "Srinagar", "state": "Jammu and Kashmir", "lat": 34.0837, "lng": 74.7973, "pin": "190001"},
    {"name": "Leh", "state": "Ladakh", "lat": 34.1526, "lng": 77.5771, "pin": "194101"},
    {"name": "Haridwar", "state": "Uttarakhand", "lat": 29.9457, "lng": 78.1642, "pin": "249401"},
    {"name": "Roorkee", "state": "Uttarakhand", "lat": 29.8543, "lng": 77.888, "pin": "247667"},
    {"name": "Haldwani", "state": "Uttarakhand", "lat": 29.2183, "lng": 79.513, "pin": "263139"},
    {"name": "Rishikesh", "state": "Uttarakhand", "lat": 30.0869, "lng": 78.2676, "pin": "249201"},
    {"name": "Gaya", "state": "Bihar", "lat": 24.7914, "lng": 85.0002, "pin": "823001"},
    {"name": "Bhagalpur", "state": "Bihar", "lat": 25.2425, "lng": 86.9842, "pin": "812001"},
    {"name": "Muzaffarpur", "state": "Bihar", "lat": 26.1209, "lng": 85.3647, "pin": "842001"},
    {"name": "Darbhanga", "state": "Bihar", "lat": 26.1542, "lng": 85.8918, "pin": "846004"},
    {"name": "Purnia", "state": "Bihar", "lat": 25.7771, "lng": 87.4753, "pin": "854301"},
    {"name": "Jamshedpur", "state": "Jharkhand", "lat": 22.8046, "lng": 86.2029, "pin": "831001"},
    {"name": "Dhanbad", "state": "Jharkhand", "lat": 23.7957, "lng": 86.4304, "pin": "826001"},
    {"name": "Bokaro", "state": "Jharkhand", "lat": 23.6693, "lng": 86.1511, "pin": "827001"},
    {"name": "Hazaribagh", "state": "Jharkhand", "lat": 23.9925, "lng": 85.3637, "pin": "825301"},
    {"name": "Cuttack", "state": "Odisha", "lat": 20.4625, "lng": 85.883, "pin": "753001"},
    {"name": "Rourkela", "state": "Odisha", "lat": 22.2604, "lng": 84.8536, "pin": "769001"},
    {"name": "Sambalpur", "state": "Odisha", "lat": 21.4669, "lng": 83.9812, "pin": "768001"},
    {"name": "Berhampur", "state": "Odisha", "lat": 19.3149, "lng": 84.7941, "pin": "760001"},
    {"name": "Bilaspur", "state": "Chhattisgarh", "lat": 22.0797, "lng": 82.1409, "pin": "495001"},
    {"name": "Durg", "state": "Chhattisgarh", "lat": 21.1904, "lng": 81.2849, "pin": "491001"},
    {"name": "Bhilai", "state": "Chhattisgarh", "lat": 21.1938, "lng": 81.3509, "pin": "490001"},
    {"name": "Korba", "state": "Chhattisgarh", "lat": 22.3595, "lng": 82.7501, "pin": "495677"},
    {"name": "Rajnandgaon", "state": "Chhattisgarh", "lat": 21.0972, "lng": 81.0346, "pin": "491441"},
    {"name": "Siliguri", "state": "West Bengal", "lat": 26.7271, "lng": 88.3953, "pin": "734001"},
    {"name": "Durgapur", "state": "West Bengal", "lat": 23.5204, "lng": 87.3119, "pin": "713201"},
    {"name": "Asansol", "state": "West Bengal", "lat": 23.6739, "lng": 86.9524, "pin": "713301"},
    {"name": "Howrah", "state": "West Bengal", "lat": 22.5958, "lng": 88.2636, "pin": "711101"},
    {"name": "Kharagpur", "state": "West Bengal", "lat": 22.346, "lng": 87.232, "pin": "721301"},
    {"name": "Malda", "state": "West Bengal", "lat": 25.011, "lng": 88.141, "pin": "732101"},
    {"name": "Darjeeling", "state": "West Bengal", "lat": 27.041, "lng": 88.2663, "pin": "734101"},
    {"name": "Agartala", "state": "Tripura", "lat": 23.8315, "lng": 91.2868, "pin": "799001"},
    {"name": "Imphal", "state": "Manipur", "lat": 24.817, "lng": 93.9368, "pin": "795001"},
    {"name": "Aizawl", "state": "Mizoram", "lat": 23.7271, "lng": 92.7176, "pin": "796001"},
    {"name": "Kohima", "state": "Nagaland", "lat": 25.6751, "lng": 94.1086, "pin": "797001"},
    {"name": "Dimapur", "state": "Nagaland", "lat": 25.9091, "lng": 93.7266, "pin": "797112"},
    {"name": "Shillong", "state": "Meghalaya", "lat": 25.5788, "lng": 91.8933, "pin": "793001"},
    {"name": "Itanagar", "state": "Arunachal Pradesh", "lat": 27.0844, "lng": 93.6053, "pin": "791111"},
    {"name": "Gangtok", "state": "Sikkim", "lat": 27.3389, "lng": 88.6065, "pin": "737101"},
    {"name": "Dibrugarh", "state": "Assam", "lat": 27.4728, "lng": 94.912, "pin": "786001"},
    {"name": "Silchar", "state": "Assam", "lat": 24.8333, "lng": 92.7789, "pin": "788001"},
    {"name": "Jorhat", "state": "Assam", "lat": 26.7509, "lng": 94.2037, "pin": "785001"},
    {"name": "Tezpur", "state": "Assam", "lat": 26.6528, "lng": 92.7926, "pin": "784001"},
    {"name": "Nagaon", "state": "Assam", "lat": 26.348, "lng": 92.684, "pin": "782001"},
    {"name": "Panaji", "state": "Goa", "lat": 15.4909, "lng": 73.8278, "pin": "403001"},
    {"name": "Margao", "state": "Goa", "lat": 15.2993, "lng": 73.978, "pin": "403601"},
    {"name": "Vasco da Gama", "state": "Goa", "lat": 15.3959, "lng": 73.8153, "pin": "403802"},
    {"name": "Mapusa", "state": "Goa", "lat": 15.5915, "lng": 73.8087, "pin": "403507"},
    {"name": "Port Blair", "state": "Andaman and Nicobar", "lat": 11.6234, "lng": 92.7265, "pin": "744101"},
]

ALIASES = {"bangalore": "Bengaluru", "bombay": "Mumbai", "madras": "Chennai",
           "calcutta": "Kolkata", "new delhi": "Delhi", "vizag": "Visakhapatnam",
           "trivandrum": "Thiruvananthapuram", "cochin": "Kochi", "mysore": "Mysuru",
           "gurgaon": "Gurugram", "mangalore": "Mangaluru",
           # Courier facility / suburb names -> their city.
           "navi mumbai": "Mumbai", "nerul": "Mumbai", "vashi": "Mumbai",
           "belapur": "Mumbai", "kharghar": "Mumbai", "panvel": "Mumbai",
           "thane": "Mumbai", "andheri": "Mumbai", "bandra": "Mumbai",
           "borivali": "Mumbai", "dadar": "Mumbai", "kurla": "Mumbai",
           "powai": "Mumbai", "bhiwandi": "Mumbai", "kalyan": "Mumbai",
           "whitefield": "Bengaluru", "electronic city": "Bengaluru",
           "hinjewadi": "Pune", "wakad": "Pune", "pimpri": "Pune",
           "salt lake": "Kolkata", "anna nagar": "Chennai",
           "velachery": "Chennai", "gachibowli": "Hyderabad",
           "hitech city": "Hyderabad", "secunderabad": "Hyderabad",
           "greater noida": "Noida", "faridabad": "Delhi",
           "ghaziabad": "Delhi",
           # Former / common names.
           "allahabad": "Prayagraj", "baroda": "Vadodara", "poona": "Pune", "calicut": "Kozhikode", "trichur": "Thrissur", "trichy": "Tiruchirappalli", "pondicherry": "Puducherry", "belgaum": "Belagavi", "gulbarga": "Kalaburagi", "bellary": "Ballari", "bijapur": "Vijayapura", "shimoga": "Shivamogga", "tumkur": "Tumakuru", "sambhajinagar": "Aurangabad", "hubli": "Hubballi", "tuticorin": "Thoothukudi", "tanjore": "Thanjavur", "alleppey": "Alappuzha", "quilon": "Kollam", "cannanore": "Kannur", "palghat": "Palakkad", "vizianagaram": "Visakhapatnam", "benaras": "Varanasi", "banaras": "Varanasi", "faizabad": "Ayodhya", "hissar": "Hisar", "simla": "Shimla", "jullundur": "Jalandhar"}

def _edit_distance(a: str, b: str) -> int:
    dp = list(range(len(a) + 1))
    for j in range(1, len(b) + 1):
        prev, dp[0] = dp[0], j
        for i in range(1, len(a) + 1):
            cur = dp[i]
            dp[i] = min(dp[i] + 1, dp[i - 1] + 1,
                        prev + (0 if a[i - 1] == b[j - 1] else 1))
            prev = cur
    return dp[len(a)]


def search_cities(q: str = "", limit: int = 20) -> list[dict]:
    """Ranked suggestions, mirroring suggestCities in src/lib/cities.ts:
    exact > name prefix > alias prefix > word prefix > contains >
    state > pincode prefix > fuzzy typos."""
    q = re.sub(r"[^a-z0-9]+", " ", (q or "").lower()).strip()
    if not q:
        return CITIES[:limit]
    compact = q.replace(" ", "")
    scored = []
    for order, c in enumerate(CITIES):
        name, state = c["name"].lower(), c["state"].lower()
        aliases = [a for a, n in ALIASES.items() if n == c["name"]]
        score = None

        def hit(v):
            nonlocal score
            if score is None or v < score:
                score = v

        if name == q:
            hit(0)
        elif name.startswith(q):
            hit(1)
        for a in aliases:
            if a == q:
                hit(1.5)
            elif a.startswith(q):
                hit(2)
        if any(w.startswith(q) for w in name.split()):
            hit(3)
        if q in name:
            hit(4)
        if any(q in a for a in aliases):
            hit(5)
        if state.startswith(q):
            hit(6)
        elif q in state:
            hit(7)
        if compact.isdigit() and c.get("pin", "").startswith(compact):
            hit(2.5)
        if score is None and len(compact) >= 4:
            max_dist = 2 if len(compact) > 5 else 1
            for t in [name.replace(" ", "")] + [a.replace(" ", "") for a in aliases]:
                d = _edit_distance(compact, t)
                if d <= max_dist:
                    hit(8 + d)
        if score is not None:
            scored.append((score, order, c))
    scored.sort(key=lambda x: (x[0], x[1]))
    return [c for _, _, c in scored[:limit]]

def _normalize_location(text: str) -> str:
    """Courier facility strings look like 'Mumbai_Nerul_C (Maharashtra)',
    'BLR-HUB/DC', 'Chennai, Tamil Nadu'. Underscores are word characters,
    so \\bMumbai\\b never matches Mumbai_Nerul_C — split on every
    separator first, then match whole tokens/phrases. Facility suffixes
    (C, HUB, DC, sort centre…) are simply unmatched tokens."""
    return re.sub(r"[^a-z]+", " ", (text or "").lower()).strip()


def find_cities_in_text(text: str) -> list[dict]:
    """Cities mentioned in text, in order of first appearance."""
    low = " " + _normalize_location(text) + " "
    found = []
    for c in CITIES:
        names = [c["name"].lower()] + [a for a, n in ALIASES.items() if n == c["name"]]
        hits = [low.find(" " + n + " ") for n in names]
        hits = [h for h in hits if h >= 0]
        if hits:
            found.append((min(hits), c))
    return [c for _, c in sorted(found, key=lambda x: x[0])]

def route_points(events: list, origin_text: str = "") -> list[dict]:
    """Chronological map journey: shipment creation/first scan -> every
    scan city -> current city. Consecutive scans in the same city are
    deduped; the final point carries the latest scan's status/time."""
    with_city = [e for e in events or [] if e.get("city")
                 and e.get("lat") is not None and e.get("lng") is not None]
    # Events arrive newest-first; sort oldest-first when timestamps exist.
    if any(e.get("datetime") for e in with_city):
        with_city = sorted(with_city, key=lambda e: e.get("datetime") or "")
    else:
        with_city = list(reversed(with_city))
    points: list[dict] = []
    for e in with_city:
        if points and points[-1]["city"] == e["city"]:
            continue
        points.append({"city": e["city"], "lat": e["lat"], "lng": e["lng"],
                       "status": e.get("status"), "datetime": e.get("datetime"),
                       "location": e.get("location"),
                       "milestone": e.get("milestone")})
    if points and with_city and points[-1]["city"] == with_city[-1]["city"]:
        last = with_city[-1]
        points[-1].update({"status": last.get("status"),
                           "datetime": last.get("datetime"),
                           "location": last.get("location"),
                           "milestone": last.get("milestone")})
    # Provider origin (where the shipment was created) starts the journey
    # when it differs from the first scan city.
    origin = find_cities_in_text(origin_text or "")
    if origin and (not points or points[0]["city"] != origin[0]["name"]):
        points.insert(0, {"city": origin[0]["name"], "lat": origin[0]["lat"],
                          "lng": origin[0]["lng"], "status": "Shipment created",
                          "datetime": None, "location": origin_text or None,
                          "milestone": "info_received"})
    return points
