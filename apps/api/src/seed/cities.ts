// Major Indian cities at launch. pincodePrefixes are the first 3 digits of the city's main postal
// district(s), used to reject a listing whose pincode is in another city. Areas are a starting
// list for filters and can be extended per city with PUT /admin/cities/:id.
export const CITIES = [
  { _id: 'bengaluru', name: 'Bengaluru', state: 'Karnataka', pincodePrefixes: ['560', '562'], areas: ['Koramangala', 'HSR Layout', 'Indiranagar', 'Whitefield', 'Marathahalli', 'BTM Layout', 'Electronic City', 'Jayanagar'] },
  { _id: 'mumbai', name: 'Mumbai', state: 'Maharashtra', pincodePrefixes: ['400', '401'], areas: ['Andheri', 'Bandra', 'Powai', 'Dadar', 'Borivali', 'Thane', 'Navi Mumbai', 'Goregaon'] },
  { _id: 'delhi', name: 'Delhi NCR', state: 'Delhi', pincodePrefixes: ['110', '122', '201'], areas: ['South Delhi', 'Dwarka', 'Rohini', 'Laxmi Nagar', 'Gurugram', 'Noida', 'Saket', 'Karol Bagh'] },
  { _id: 'hyderabad', name: 'Hyderabad', state: 'Telangana', pincodePrefixes: ['500'], areas: ['Gachibowli', 'Madhapur', 'Kondapur', 'Kukatpally', 'Banjara Hills', 'Secunderabad'] },
  { _id: 'chennai', name: 'Chennai', state: 'Tamil Nadu', pincodePrefixes: ['600'], areas: ['T Nagar', 'Adyar', 'Velachery', 'Anna Nagar', 'OMR', 'Tambaram'] },
  { _id: 'kolkata', name: 'Kolkata', state: 'West Bengal', pincodePrefixes: ['700'], areas: ['Salt Lake', 'New Town', 'Park Street', 'Behala', 'Howrah', 'Dum Dum'] },
  { _id: 'pune', name: 'Pune', state: 'Maharashtra', pincodePrefixes: ['411', '412'], areas: ['Hinjewadi', 'Kothrud', 'Baner', 'Viman Nagar', 'Hadapsar', 'Wakad'] },
  { _id: 'ahmedabad', name: 'Ahmedabad', state: 'Gujarat', pincodePrefixes: ['380', '382'], areas: ['Navrangpura', 'Satellite', 'Bopal', 'Maninagar', 'Vastrapur'] },
  { _id: 'jaipur', name: 'Jaipur', state: 'Rajasthan', pincodePrefixes: ['302', '303'], areas: ['Malviya Nagar', 'Vaishali Nagar', 'Mansarovar', 'C-Scheme', 'Jagatpura'] },
  { _id: 'lucknow', name: 'Lucknow', state: 'Uttar Pradesh', pincodePrefixes: ['226'], areas: ['Gomti Nagar', 'Hazratganj', 'Indira Nagar', 'Aliganj', 'Alambagh'] },
  { _id: 'patna', name: 'Patna', state: 'Bihar', pincodePrefixes: ['800', '801'], areas: ['Boring Road', 'Kankarbagh', 'Patliputra', 'Rajendra Nagar', 'Bailey Road', 'Danapur'] },
  { _id: 'chandigarh', name: 'Chandigarh Tricity', state: 'Chandigarh', pincodePrefixes: ['160', '134', '140'], areas: ['Sector 17', 'Sector 35', 'Mohali', 'Panchkula', 'Zirakpur'] },
  { _id: 'kochi', name: 'Kochi', state: 'Kerala', pincodePrefixes: ['682', '683'], areas: ['Kakkanad', 'Edappally', 'Vyttila', 'Fort Kochi', 'Aluva'] },
  { _id: 'indore', name: 'Indore', state: 'Madhya Pradesh', pincodePrefixes: ['452', '453'], areas: ['Vijay Nagar', 'Palasia', 'Rajwada', 'Bhawarkuan'] },
  { _id: 'bhubaneswar', name: 'Bhubaneswar', state: 'Odisha', pincodePrefixes: ['751', '752'], areas: ['Saheed Nagar', 'Patia', 'Khandagiri', 'Nayapalli'] },
  { _id: 'guwahati', name: 'Guwahati', state: 'Assam', pincodePrefixes: ['781'], areas: ['Dispur', 'Ganeshguri', 'Paltan Bazaar', 'Beltola'] },
  { _id: 'nagpur', name: 'Nagpur', state: 'Maharashtra', pincodePrefixes: ['440', '441'], areas: ['Dharampeth', 'Sitabuldi', 'Manish Nagar', 'Sadar'] },
  { _id: 'coimbatore', name: 'Coimbatore', state: 'Tamil Nadu', pincodePrefixes: ['641'], areas: ['RS Puram', 'Gandhipuram', 'Peelamedu', 'Saibaba Colony'] },
  { _id: 'visakhapatnam', name: 'Visakhapatnam', state: 'Andhra Pradesh', pincodePrefixes: ['530', '531'], areas: ['MVP Colony', 'Dwaraka Nagar', 'Gajuwaka', 'Madhurawada'] },
  { _id: 'surat', name: 'Surat', state: 'Gujarat', pincodePrefixes: ['394', '395'], areas: ['Adajan', 'Vesu', 'Athwa', 'Varachha'] },
]
