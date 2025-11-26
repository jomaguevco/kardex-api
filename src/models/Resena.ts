import { DataTypes, Model, Optional } from 'sequelize';
import sequelize from '../config/database';

interface ResenaAttributes {
  id: number;
  producto_id: number;
  usuario_id: number;
  puntuacion: number; // 1-5 estrellas
  comentario?: string;
  fecha_creacion?: Date;
}

interface ResenaCreationAttributes extends Optional<ResenaAttributes, 'id' | 'comentario' | 'fecha_creacion'> {}

class Resena extends Model<ResenaAttributes, ResenaCreationAttributes> implements ResenaAttributes {
  public id!: number;
  public producto_id!: number;
  public usuario_id!: number;
  public puntuacion!: number;
  public comentario?: string;
  public readonly fecha_creacion!: Date;

  // Asociaciones
  public readonly usuario?: any;
  public readonly producto?: any;
}

Resena.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true
    },
    producto_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: 'productos',
        key: 'id'
      }
    },
    usuario_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: 'usuarios',
        key: 'id'
      }
    },
    puntuacion: {
      type: DataTypes.INTEGER,
      allowNull: false,
      validate: {
        min: 1,
        max: 5
      }
    },
    comentario: {
      type: DataTypes.TEXT,
      allowNull: true
    }
  },
  {
    sequelize,
    tableName: 'resenas',
    timestamps: true,
    createdAt: 'fecha_creacion',
    updatedAt: false,
    underscored: true
  }
);

export default Resena;

